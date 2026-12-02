// Match history aggregate: matches + match_participants + user_game_stats.
import type {
  GameStats,
  LeaderboardEntry,
  MatchMode,
  MatchParticipant,
  MatchSummary,
} from '../../shared/api'
import type { GameId } from '../../shared/games/types'
import { parseJsonSafe, placeholders, rowsOf } from './util'
import { toUserPublic } from './users'

export interface ParticipantInput {
  userId: number
  placement: number
  score: number
  eliminated: boolean
  ratingBefore: number
  ratingAfter: number
  details: Record<string, number>
  /** Counts as a win in the stats (placement 1 against at least one opponent). */
  win: boolean
}

export interface MatchInput {
  roomId: number | null
  gameId: GameId
  roomName: string | null
  mode: MatchMode
  /** Ranked matches feed ratings, total score and the leaderboard. */
  ranked: boolean
  settingsJson: string
  startedAt: number
  endedAt: number
  durationSeconds: number
  participants: ParticipantInput[]
}

/** Stats upsert. Ranked room matches update everything, unranked ones only the play counters. */
function statsStatement(
  db: D1Database,
  m: MatchInput,
  p: ParticipantInput,
  guardSql: string,
  guardBinds: unknown[]
): D1PreparedStatement {
  // Which counters a match feeds: ranked -> all; solo -> played/best_score/seconds; other -> played/seconds.
  const ranked = m.ranked
  const solo = m.mode === 'solo'
  const delta = ranked ? p.ratingAfter - p.ratingBefore : 0
  return db
    .prepare(
      `INSERT INTO user_game_stats
         (user_id, game_id, played, wins, ranked_played, best_score, total_score, rating, total_seconds, last_played_at)
       SELECT ?1, ?2, 1, ?3, ?4, ?5, ?6, 1000 + ?7, ?8, ?9
       WHERE ${guardSql}
       ON CONFLICT(user_id, game_id) DO UPDATE SET
         played = played + 1,
         wins = wins + excluded.wins,
         ranked_played = ranked_played + excluded.ranked_played,
         best_score = MAX(best_score, excluded.best_score),
         total_score = total_score + excluded.total_score,
         rating = rating + (excluded.rating - 1000),
         total_seconds = total_seconds + excluded.total_seconds,
         last_played_at = MAX(COALESCE(last_played_at, 0), excluded.last_played_at)`
    )
    .bind(
      p.userId,
      m.gameId,
      ranked && p.win ? 1 : 0,
      ranked ? 1 : 0,
      ranked || solo ? Math.max(0, p.score) : 0,
      ranked ? p.score : 0,
      delta,
      m.durationSeconds,
      m.endedAt,
      ...guardBinds
    )
}

/**
 * Records a finished room exactly once. All statements run in one D1 batch (one transaction) and
 * every statement is guarded by `rooms.recorded_at IS NULL`, which the last statement sets; a
 * second call (or a concurrent one, batches are serialised) therefore changes nothing.
 */
export async function recordRoomMatch(db: D1Database, roomId: number, m: MatchInput, now: number): Promise<void> {
  const open = 'EXISTS (SELECT 1 FROM rooms WHERE id = ? AND recorded_at IS NULL)'
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO matches
           (game_id, room_id, room_name, mode, ranked, settings_json, started_at, ended_at, duration_seconds)
         SELECT ?, ?, ?, 'room', ?, ?, ?, ?, ? WHERE ${open}`
      )
      .bind(
        m.gameId,
        roomId,
        m.roomName,
        m.ranked ? 1 : 0,
        m.settingsJson,
        m.startedAt,
        m.endedAt,
        m.durationSeconds,
        roomId
      ),
    ...m.participants.map((p) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO match_participants
             (match_id, user_id, game_id, ranked, ended_at, placement, score, eliminated, win, rating_before, rating_after, details_json)
           SELECT mt.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           FROM matches mt WHERE mt.room_id = ? AND ${open}`
        )
        .bind(
          p.userId,
          m.gameId,
          m.ranked ? 1 : 0,
          m.endedAt,
          p.placement,
          p.score,
          p.eliminated ? 1 : 0,
          p.win ? 1 : 0,
          p.ratingBefore,
          p.ratingAfter,
          JSON.stringify(p.details),
          roomId,
          roomId
        )
    ),
    ...m.participants.map((p) => statsStatement(db, m, p, open, [roomId])),
    db.prepare('UPDATE rooms SET recorded_at = ?, secret_json = NULL WHERE id = ? AND recorded_at IS NULL').bind(now, roomId),
  ])
}

/** Marks a finished room as settled when it has nothing to record (no contestants). */
export async function markRoomRecorded(db: D1Database, roomId: number, now: number): Promise<void> {
  await db.prepare('UPDATE rooms SET recorded_at = ?, secret_json = NULL WHERE id = ? AND recorded_at IS NULL').bind(now, roomId).run()
}

/** Solo results: one match, one participant, unranked history. Returns the new match id. */
export async function recordSoloMatch(db: D1Database, m: MatchInput): Promise<number> {
  const p = m.participants[0]!
  const res = await db.batch([
    db
      .prepare(
        `INSERT INTO matches (game_id, room_id, room_name, mode, ranked, settings_json, started_at, ended_at, duration_seconds)
         VALUES (?, NULL, NULL, 'solo', 0, ?, ?, ?, ?) RETURNING id`
      )
      .bind(m.gameId, m.settingsJson, m.startedAt, m.endedAt, m.durationSeconds),
    db
      .prepare(
        `INSERT INTO match_participants
           (match_id, user_id, game_id, ranked, ended_at, placement, score, eliminated, rating_before, rating_after, details_json)
         VALUES (last_insert_rowid(), ?, ?, 0, ?, 1, ?, 0, 1000, 1000, ?)`
      )
      .bind(p.userId, m.gameId, m.endedAt, p.score, JSON.stringify(p.details)),
    statsStatement(db, m, p, '1 = 1', []),
  ])
  return rowsOf<{ id: number }>(res[0]!)[0]!.id
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

interface MatchRow {
  id: number
  game_id: GameId
  room_id: number | null
  room_name: string | null
  mode: MatchMode
  ranked: number
  started_at: number
  ended_at: number
  duration_seconds: number
}

interface ParticipantRow {
  match_id: number
  user_id: number
  placement: number
  score: number
  eliminated: number
  rating_before: number
  rating_after: number
  details_json: string
  username: string
  display_name: string
  avatar_color: string
  avatar_updated_at: number | null
  user_created_at: number
}

function detailsOf(json: string): Record<string, number> {
  const raw = parseJsonSafe(json)
  const out: Record<string, number> = {}
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
  }
  return out
}

/** Hydrates matches (participants included) in the order of `ids`; missing ids are skipped. */
export async function loadMatchSummaries(db: D1Database, ids: number[]): Promise<MatchSummary[]> {
  if (ids.length === 0) return []
  const ph = placeholders(ids.length)
  const [mRes, pRes] = await db.batch([
    db.prepare(`SELECT * FROM matches WHERE id IN (${ph})`).bind(...ids),
    db
      .prepare(
        `SELECT p.*, u.username, u.display_name, u.avatar_color, u.avatar_updated_at, u.created_at AS user_created_at
         FROM match_participants p INNER JOIN users u ON u.id = p.user_id
         WHERE p.match_id IN (${ph}) ORDER BY p.placement ASC, u.username ASC`
      )
      .bind(...ids),
  ])
  const byMatch = new Map<number, MatchParticipant[]>()
  for (const p of rowsOf<ParticipantRow>(pRes!)) {
    const list = byMatch.get(p.match_id) ?? []
    list.push({
      user: toUserPublic({
        id: p.user_id,
        username: p.username,
        display_name: p.display_name,
        avatar_color: p.avatar_color, avatar_updated_at: p.avatar_updated_at,
        created_at: p.user_created_at,
      }),
      placement: p.placement,
      score: p.score,
      eliminated: p.eliminated === 1,
      ratingDelta: p.rating_after - p.rating_before,
      details: detailsOf(p.details_json),
    })
    byMatch.set(p.match_id, list)
  }
  const rows = new Map(rowsOf<MatchRow>(mRes!).map((r) => [r.id, r]))
  const out: MatchSummary[] = []
  for (const id of ids) {
    const r = rows.get(id)
    if (!r) continue
    out.push({
      id: r.id,
      gameId: r.game_id,
      mode: r.mode,
      roomId: r.room_id,
      roomName: r.room_name,
      ranked: r.ranked === 1,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      durationSeconds: r.duration_seconds,
      participants: byMatch.get(r.id) ?? [],
    })
  }
  return out
}

export async function findMatchIdByRoom(db: D1Database, roomId: number): Promise<number | null> {
  const row = await db.prepare('SELECT id FROM matches WHERE room_id = ?').bind(roomId).first<{ id: number }>()
  return row?.id ?? null
}

export interface HistoryCursor {
  endedAt: number
  matchId: number
}

export function encodeCursor(c: HistoryCursor): string {
  return `${c.endedAt}.${c.matchId}`
}

export function decodeCursor(raw: string | undefined): HistoryCursor | null {
  const m = raw ? /^(\d{1,16})\.(\d{1,16})$/.exec(raw) : null
  return m ? { endedAt: Number(m[1]), matchId: Number(m[2]) } : null
}

export const HISTORY_PAGE_SIZE = 20

/** One page of a user's history, newest first (fetches one extra row to know if more follow). */
export async function listUserMatchIds(
  db: D1Database,
  userId: number,
  opts: { gameId?: GameId; cursor?: HistoryCursor | null; limit: number }
): Promise<{ ids: number[]; next: HistoryCursor | null }> {
  const where = ['p.user_id = ?']
  const binds: unknown[] = [userId]
  if (opts.gameId) {
    where.push('p.game_id = ?')
    binds.push(opts.gameId)
  }
  if (opts.cursor) {
    where.push('(p.ended_at, p.match_id) < (?, ?)')
    binds.push(opts.cursor.endedAt, opts.cursor.matchId)
  }
  const res = await db
    .prepare(
      `SELECT p.match_id, p.ended_at FROM match_participants p WHERE ${where.join(' AND ')}
       ORDER BY p.ended_at DESC, p.match_id DESC LIMIT ${opts.limit + 1}`
    )
    .bind(...binds)
    .all<{ match_id: number; ended_at: number }>()
  const rows = rowsOf<{ match_id: number; ended_at: number }>(res)
  const page = rows.slice(0, opts.limit)
  const last = page[page.length - 1]
  return {
    ids: page.map((r) => r.match_id),
    next: rows.length > opts.limit && last ? { endedAt: last.ended_at, matchId: last.match_id } : null,
  }
}

interface StatsRow {
  user_id: number
  game_id: GameId
  played: number
  wins: number
  ranked_played: number
  best_score: number
  total_score: number
  rating: number
  total_seconds: number
  last_played_at: number | null
}

function toGameStats(r: StatsRow): GameStats {
  return {
    gameId: r.game_id,
    played: r.played,
    wins: r.wins,
    rankedPlayed: r.ranked_played,
    bestScore: r.best_score,
    totalScore: r.total_score,
    rating: r.rating,
    totalSeconds: r.total_seconds,
    lastPlayedAt: r.last_played_at,
  }
}

export function emptyStats(gameId: GameId): GameStats {
  return {
    gameId,
    played: 0,
    wins: 0,
    rankedPlayed: 0,
    bestScore: 0,
    totalScore: 0,
    rating: 1000,
    totalSeconds: 0,
    lastPlayedAt: null,
  }
}

export async function loadUserStats(db: D1Database, userId: number): Promise<GameStats[]> {
  const res = await db.prepare('SELECT * FROM user_game_stats WHERE user_id = ?').bind(userId).all<StatsRow>()
  return rowsOf<StatsRow>(res).map(toGameStats)
}

/** Current ratings of several users in one game (default 1000 for users without stats). */
export async function loadRatings(db: D1Database, gameId: GameId, userIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>()
  if (userIds.length === 0) return out
  const res = await db
    .prepare(`SELECT user_id, rating FROM user_game_stats WHERE game_id = ? AND user_id IN (${placeholders(userIds.length)})`)
    .bind(gameId, ...userIds)
    .all<{ user_id: number; rating: number }>()
  for (const r of rowsOf<{ user_id: number; rating: number }>(res)) out.set(r.user_id, r.rating)
  return out
}

interface BoardRow {
  user_id: number
  username: string
  display_name: string
  avatar_color: string
  avatar_updated_at: number | null
  user_created_at: number
  rating: number
  played: number
  wins: number
  best_score: number
  total_score: number
  sort_value: number
}

function boardEntries(rows: BoardRow[]): LeaderboardEntry[] {
  let rank = 0
  let prev: number | null = null
  return rows.map((r, i) => {
    if (prev === null || r.sort_value !== prev) rank = i + 1
    prev = r.sort_value
    return {
      rank,
      user: toUserPublic({
        id: r.user_id,
        username: r.username,
        display_name: r.display_name,
        avatar_color: r.avatar_color, avatar_updated_at: r.avatar_updated_at,
        created_at: r.user_created_at,
      }),
      rating: r.rating,
      played: r.played,
      wins: r.wins,
      bestScore: r.best_score,
      totalScore: r.total_score,
    }
  })
}

export const LEADERBOARD_SIZE = 100

/** All-time board from the maintained aggregate (ranked matches only). */
export async function leaderboardAllTime(
  db: D1Database,
  gameId: GameId,
  metric: 'rating' | 'totalScore'
): Promise<LeaderboardEntry[]> {
  const col = metric === 'rating' ? 's.rating' : 's.total_score'
  const second = metric === 'rating' ? 's.total_score' : 's.rating'
  const res = await db
    .prepare(
      `SELECT s.user_id, u.username, u.display_name, u.avatar_color, u.avatar_updated_at, u.created_at AS user_created_at,
              s.rating, s.ranked_played AS played, s.wins, s.best_score, s.total_score, ${col} AS sort_value
       FROM user_game_stats s INNER JOIN users u ON u.id = s.user_id
       WHERE s.game_id = ? AND s.ranked_played > 0
       ORDER BY ${col} DESC, ${second} DESC, u.username ASC LIMIT ${LEADERBOARD_SIZE}`
    )
    .bind(gameId)
    .all<BoardRow>()
  return boardEntries(rowsOf<BoardRow>(res))
}

/** Board over ranked matches that ended after `since` (rating metric = rating gained in the period). */
export async function leaderboardSince(
  db: D1Database,
  gameId: GameId,
  metric: 'rating' | 'totalScore',
  since: number
): Promise<LeaderboardEntry[]> {
  const sort = metric === 'rating' ? 'SUM(p.rating_after - p.rating_before)' : 'SUM(p.score)'
  const secondary = metric === 'rating' ? 'SUM(p.score)' : 'SUM(p.rating_after - p.rating_before)'
  const res = await db
    .prepare(
      `SELECT p.user_id, u.username, u.display_name, u.avatar_color, u.avatar_updated_at, u.created_at AS user_created_at,
              COALESCE(s.rating, 1000) AS rating, COUNT(*) AS played,
              SUM(p.win) AS wins,
              MAX(p.score) AS best_score, SUM(p.score) AS total_score, ${sort} AS sort_value
       FROM match_participants p
       INNER JOIN users u ON u.id = p.user_id
       LEFT JOIN user_game_stats s ON s.user_id = p.user_id AND s.game_id = p.game_id
       WHERE p.game_id = ? AND p.ranked = 1 AND p.ended_at >= ?
       GROUP BY p.user_id
       ORDER BY ${sort} DESC, ${secondary} DESC, u.username ASC LIMIT ${LEADERBOARD_SIZE}`
    )
    .bind(gameId, since)
    .all<BoardRow>()
  return boardEntries(rowsOf<BoardRow>(res))
}

/** Everything the overview needs (player count, matches, live rooms per game) in ONE round trip. */
export async function overviewStats(
  db: D1Database,
  since: number
): Promise<{
  players: number
  matchesToday: number
  perGame: Array<{ game_id: GameId; matches: number }>
  live: Array<{ game_id: GameId; live: number }>
}> {
  const [users, perGame, today, live] = await db.batch([
    db.prepare('SELECT COUNT(*) AS n FROM users'),
    db.prepare('SELECT game_id, COUNT(*) AS matches FROM matches GROUP BY game_id'),
    db.prepare('SELECT COUNT(*) AS n FROM matches WHERE ended_at >= ?').bind(since),
    db.prepare(`SELECT game_id, COUNT(*) AS live FROM rooms WHERE status IN ('waiting', 'playing') GROUP BY game_id`),
  ])
  return {
    players: rowsOf<{ n: number }>(users!)[0]?.n ?? 0,
    matchesToday: rowsOf<{ n: number }>(today!)[0]?.n ?? 0,
    perGame: rowsOf(perGame!),
    live: rowsOf(live!),
  }
}
