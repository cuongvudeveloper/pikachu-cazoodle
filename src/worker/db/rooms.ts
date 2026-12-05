// Room aggregate: rooms + room_members. SQL only; rules live in services/.
import { DEFAULT_DURATION, type GameId } from '../../shared/games/types'
import type { MemberRole, MemberState, RoomStatus } from '../../shared/api'
import { changesOf, placeholders, rowsOf } from './util'

/** A running room without a clock ends once no contestant has been seen for this long. */
export const ABANDONED_ROOM_MS = 10 * 60_000

export interface RoomRow {
  id: number
  game_id: GameId
  name: string
  password_hash: string | null
  owner_id: number | null
  status: RoomStatus
  duration_minutes: number
  settings_json: string
  is_quickplay: number
  game_state_json: string | null
  state_version: number
  created_at: number
  started_at: number | null
  ended_at: number | null
  recorded_at: number | null
}

export interface MemberRow {
  room_id: number
  user_id: number
  role: MemberRole
  state: MemberState
  choice: string | null
  /** Waiting-room confirmation (1 = ready). */
  is_ready: number
  progress_json: string | null
  joined_at: number
  last_seen_at: number
  last_progress_at: number | null
  entered_at: number | null
  username: string
  display_name: string
  avatar_color: string
  avatar_updated_at: number | null
  user_created_at: number
}

export interface RoomRecord {
  room: RoomRow
  members: MemberRow[]
  /** Recorded match of a finished room (null otherwise); read in the same statement as the room. */
  matchId: number | null
  /** Newest chat message id of a non-finished room (0 when empty or finished). */
  chatLastId: number
}

export const MAX_ROOM_MEMBERS = 20

const MEMBER_SELECT = `SELECT m.*, u.username, u.display_name, u.avatar_color, u.avatar_updated_at, u.created_at AS user_created_at
  FROM room_members m INNER JOIN users u ON u.id = m.user_id`

// Explicit columns: secret_json (Pikachu boards) is only read by loadRoomSecret.
// A room without a clock (no_clock = 1) reads as duration_minutes = 0 (UNLIMITED_DURATION).
const ROOM_COLUMNS = `id, game_id, name, password_hash, owner_id, status,
  CASE WHEN no_clock = 1 THEN 0 ELSE duration_minutes END AS duration_minutes, settings_json,
  is_quickplay, game_state_json, state_version, created_at, started_at, ended_at, recorded_at`

// The match id and the newest chat id ride along as index-seek subqueries (matches.room_id is UNIQUE,
// idx_chat_room covers MAX(id)), so the room response needs no extra round trips for them.
const ROOM_SELECT = `SELECT ${ROOM_COLUMNS},
  CASE WHEN status = 'finished' THEN (SELECT mt.id FROM matches mt WHERE mt.room_id = rooms.id) END AS match_id,
  CASE WHEN status != 'finished' THEN (SELECT MAX(c.id) FROM chat_messages c WHERE c.room_id = rooms.id) END AS chat_last_id
  FROM rooms WHERE id = ?`

/**
 * Loads a room with its members in ONE D1 round trip. `before` statements run first in the same batch
 * (used to fold a heartbeat write into the read).
 */
export async function loadRoom(db: D1Database, id: number, before: D1PreparedStatement[] = []): Promise<RoomRecord | null> {
  const res = await db.batch([
    ...before,
    db.prepare(ROOM_SELECT).bind(id),
    db.prepare(`${MEMBER_SELECT} WHERE m.room_id = ? ORDER BY m.joined_at ASC, m.user_id ASC`).bind(id),
  ])
  const roomRes = res[before.length]!
  const memberRes = res[before.length + 1]!
  const row = rowsOf<RoomRow & { match_id: number | null; chat_last_id: number | null }>(roomRes)[0]
  if (!row) return null
  const { match_id: matchId, chat_last_id: chatLastId, ...room } = row
  return { room, members: rowsOf<MemberRow>(memberRes), matchId, chatLastId: chatLastId ?? 0 }
}

/** The server-only data of a room (Pikachu boards). Only `enter` needs it. */
export async function loadRoomSecret(db: D1Database, id: number): Promise<string | null> {
  const row = await db.prepare('SELECT secret_json FROM rooms WHERE id = ?').bind(id).first<{ secret_json: string | null }>()
  return row?.secret_json ?? null
}

// Memberships a user gives up when joining/creating another room: everything in waiting rooms and
// spectator seats in running matches. Contestants of a running match are never removed (locked).
const SWITCH_AWAY_WHERE = `user_id = ?1 AND (
    room_id IN (SELECT id FROM rooms WHERE status = 'waiting')
    OR (role = 'spectator' AND room_id IN (SELECT id FROM rooms WHERE status = 'playing'))
  )`

export interface NewRoom {
  gameId: GameId
  name: string
  /** When true the name is `<name> #<id>` (quick play). */
  numberedName: boolean
  passwordHash: string | null
  ownerId: number
  durationMinutes: number
  settingsJson: string
  isQuickplay: boolean
  now: number
}

/** Atomically leaves other waiting rooms, creates the room and seats the owner. */
export async function createRoomWithOwner(
  db: D1Database,
  r: NewRoom
): Promise<{ roomId: number; leftRoomIds: number[] }> {
  const res = await db.batch([
    db.prepare(`DELETE FROM room_members WHERE ${SWITCH_AWAY_WHERE} RETURNING room_id`).bind(r.ownerId),
    db
      .prepare(
        `INSERT INTO rooms (game_id, name, password_hash, owner_id, status, duration_minutes, no_clock, settings_json,
                            is_quickplay, state_version, created_at)
         VALUES (?1, ?2, ?3, ?4, 'waiting', CASE WHEN ?5 = 0 THEN ?9 ELSE ?5 END, CASE WHEN ?5 = 0 THEN 1 ELSE 0 END, ?6, ?7, 0, ?8)
         RETURNING id`
      )
      .bind(r.gameId, r.name, r.passwordHash, r.ownerId, r.durationMinutes, r.settingsJson, r.isQuickplay ? 1 : 0, r.now, DEFAULT_DURATION),
    db
      .prepare(`UPDATE rooms SET name = name || ' #' || id WHERE id = last_insert_rowid() AND ? = 1`)
      .bind(r.numberedName ? 1 : 0),
    db
      .prepare(
        `INSERT INTO room_members (room_id, user_id, role, state, joined_at, last_seen_at)
         VALUES (last_insert_rowid(), ?, 'player', 'ready', ?, ?)`
      )
      .bind(r.ownerId, r.now, r.now),
  ])
  const roomId = rowsOf<{ id: number }>(res[1]!)[0]?.id
  if (!roomId) throw new Error('createRoomWithOwner: room was not created')
  return { roomId, leftRoomIds: rowsOf<{ room_id: number }>(res[0]!).map((x) => x.room_id) }
}

/**
 * Seats a user in a room in one atomic batch. The role is decided inside SQL so a room that
 * starts between the read and the write seats the newcomer as a spectator. Returns null when the
 * insert changed nothing (room full / finished / gone, or the user already sits in it), else the
 * rooms the user left.
 */
export async function joinRoomMember(
  db: D1Database,
  p: { roomId: number; userId: number; maxPlayers: number; asSpectator: boolean; now: number }
): Promise<{ leftRoomIds: number[] } | null> {
  const res = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO room_members (room_id, user_id, role, state, joined_at, last_seen_at)
         SELECT r.id, ?2,
                CASE WHEN ?5 = 0 AND r.status = 'waiting'
                      AND (SELECT COUNT(*) FROM room_members WHERE room_id = r.id AND role = 'player') < ?3
                     THEN 'player' ELSE 'spectator' END,
                'ready', ?4, ?4
         FROM rooms r
         WHERE r.id = ?1 AND r.status != 'finished'
           AND (SELECT COUNT(*) FROM room_members WHERE room_id = r.id) < ?6`
      )
      .bind(p.roomId, p.userId, p.maxPlayers, p.now, p.asSpectator ? 1 : 0, MAX_ROOM_MEMBERS),
    db
      .prepare(
        `DELETE FROM room_members
         WHERE ${SWITCH_AWAY_WHERE} AND room_id != ?2
           AND EXISTS (SELECT 1 FROM room_members WHERE room_id = ?2 AND user_id = ?1)
         RETURNING room_id`
      )
      .bind(p.userId, p.roomId),
  ])
  if (changesOf(res[0]!) === 0) return null
  return { leftRoomIds: rowsOf<{ room_id: number }>(res[1]!).map((x) => x.room_id) }
}

/**
 * Leave / kick write. Guarded in SQL: once the room runs, only spectators can still be removed, so a
 * leave or kick that was validated against a waiting room cannot drop a contestant that a
 * concurrent start just seated.
 */
export async function removeMember(db: D1Database, roomId: number, userId: number): Promise<boolean> {
  const res = await db
    .prepare(
      `DELETE FROM room_members WHERE room_id = ?1 AND user_id = ?2
         AND (role = 'spectator' OR room_id IN (SELECT id FROM rooms WHERE status = 'waiting'))`
    )
    .bind(roomId, userId)
    .run()
  return changesOf(res) > 0
}

/** Switches role (waiting rooms only; the player cap is checked inside the statement). */
export async function setMemberRole(
  db: D1Database,
  p: { roomId: number; userId: number; role: MemberRole; maxPlayers: number }
): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE room_members
       SET role = ?3, choice = CASE WHEN ?3 = 'spectator' THEN NULL ELSE choice END,
           is_ready = CASE WHEN role = ?3 THEN is_ready ELSE 0 END
       WHERE room_id = ?1 AND user_id = ?2
         AND room_id IN (SELECT id FROM rooms WHERE status = 'waiting')
         AND (?3 = 'spectator' OR role = 'player'
              OR (SELECT COUNT(*) FROM room_members WHERE room_id = ?1 AND role = 'player') < ?4)`
    )
    .bind(p.roomId, p.userId, p.role, p.maxPlayers)
    .run()
  return changesOf(res) > 0
}

/** Sets a contestant's ready flag (waiting rooms only). Returns false when nothing matched. */
export async function setMemberReady(
  db: D1Database,
  p: { roomId: number; userId: number; ready: boolean }
): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE room_members SET is_ready = ?3
       WHERE room_id = ?1 AND user_id = ?2 AND role = 'player'
         AND room_id IN (SELECT id FROM rooms WHERE status = 'waiting')`
    )
    .bind(p.roomId, p.userId, p.ready ? 1 : 0)
    .run()
  return changesOf(res) > 0
}

/** Sets (or clears) a contestant's choice; uniqueness is enforced inside the UPDATE. */
export async function setMemberChoice(
  db: D1Database,
  p: { roomId: number; userId: number; choice: string | null; unique: boolean }
): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE room_members SET choice = ?3
       WHERE room_id = ?1 AND user_id = ?2 AND role = 'player'
         AND room_id IN (SELECT id FROM rooms WHERE status = 'waiting')
         AND (?4 = 0 OR ?3 IS NULL OR NOT EXISTS (
           SELECT 1 FROM room_members o WHERE o.room_id = ?1 AND o.choice = ?3 AND o.user_id != ?2))`
    )
    .bind(p.roomId, p.userId, p.choice, p.unique ? 1 : 0)
    .run()
  return changesOf(res) > 0
}

/**
 * Owner edit of name / duration / rules. A change of duration or rules clears every ready flag in the
 * same batch, so contestants confirm the rules they will actually play (a rename alone keeps them).
 */
export async function updateRoomConfig(
  db: D1Database,
  p: { roomId: number; ownerId: number; name?: string; durationMinutes?: number; settingsJson?: string }
): Promise<boolean> {
  const [res] = await db.batch([
    db
      .prepare(
        `UPDATE rooms SET name = COALESCE(?3, name),
                duration_minutes = CASE WHEN ?4 IS NULL OR ?4 = 0 THEN duration_minutes ELSE ?4 END,
                no_clock = CASE WHEN ?4 IS NULL THEN no_clock WHEN ?4 = 0 THEN 1 ELSE 0 END,
                settings_json = COALESCE(?5, settings_json)
         WHERE id = ?1 AND owner_id = ?2 AND status = 'waiting'`
      )
      .bind(p.roomId, p.ownerId, p.name ?? null, p.durationMinutes ?? null, p.settingsJson ?? null),
    db
      .prepare(
        `UPDATE room_members SET is_ready = 0
         WHERE room_id = ?1 AND is_ready = 1 AND (?2 IS NOT NULL OR ?3 IS NOT NULL)
           AND room_id IN (SELECT id FROM rooms WHERE id = ?1 AND owner_id = ?4 AND status = 'waiting')`
      )
      .bind(p.roomId, p.durationMinutes ?? null, p.settingsJson ?? null, p.ownerId),
  ])
  return changesOf(res!) > 0
}

export interface StartWrite {
  roomId: number
  now: number
  secretJson: string | null
  gameStateJson: string | null
  stateVersion: number
  memberState: MemberState
  minPlayers: number
  /** Contestant ids in seating order; the start only applies if the roster is still exactly this. */
  roster: number[]
  /** Auto-assigned choices for contestants without one. */
  choices: Array<{ userId: number; choice: string }>
}

/** Atomic start: guarded on status, roster, contestant count and readiness. Returns false when refused. */
export async function startRoomWrite(db: D1Database, s: StartWrite): Promise<boolean> {
  const guard = `EXISTS (SELECT 1 FROM rooms WHERE id = ?1 AND status = 'playing' AND started_at = ?2)`
  const res = await db.batch([
    db
      .prepare(
        `UPDATE rooms SET status = 'playing', started_at = ?2, ended_at = NULL, secret_json = ?3,
                game_state_json = ?4, state_version = ?5
         WHERE id = ?1 AND status = 'waiting'
           AND (SELECT COUNT(*) FROM room_members WHERE room_id = ?1 AND role = 'player') >= ?6
           AND (SELECT COALESCE(group_concat(user_id, ','), '') FROM
                  (SELECT user_id FROM room_members WHERE room_id = ?1 AND role = 'player'
                   ORDER BY joined_at ASC, user_id ASC)) = ?7
           AND NOT EXISTS (SELECT 1 FROM room_members WHERE room_id = ?1 AND role = 'player'
                             AND is_ready = 0 AND user_id IS NOT rooms.owner_id)`
      )
      .bind(s.roomId, s.now, s.secretJson, s.gameStateJson, s.stateVersion, s.minPlayers, s.roster.join(',')),
    db
      .prepare(
        `UPDATE room_members SET state = ?3, is_ready = 0, progress_json = NULL, last_seen_at = ?2,
                last_progress_at = NULL, entered_at = NULL
         WHERE room_id = ?1 AND role = 'player' AND ${guard}`
      )
      .bind(s.roomId, s.now, s.memberState),
    ...s.choices.map((c) =>
      db
        .prepare(
          `UPDATE room_members SET choice = ?3
           WHERE room_id = ?1 AND user_id = ?4 AND choice IS NULL AND ${guard}`
        )
        .bind(s.roomId, s.now, c.choice, c.userId)
    ),
  ])
  return changesOf(res[0]!) > 0
}

/** playing -> finished. Returns true for the one caller whose statement changed the row. */
export async function finishRoomRow(db: D1Database, roomId: number, endedAt: number): Promise<boolean> {
  const res = await db
    .prepare("UPDATE rooms SET status = 'finished', ended_at = ? WHERE id = ? AND status = 'playing'")
    .bind(endedAt, roomId)
    .run()
  return changesOf(res) > 0
}

export async function eliminateMembers(db: D1Database, roomId: number, userIds: number[]): Promise<void> {
  if (userIds.length === 0) return
  await db
    .prepare(
      `UPDATE room_members SET state = 'eliminated'
       WHERE room_id = ? AND role = 'player' AND state != 'eliminated' AND user_id IN (${placeholders(userIds.length)})`
    )
    .bind(roomId, ...userIds)
    .run()
}

/** Finishes a playing room whose contestants are all eliminated (or that has none). */
export async function finishIfNoContestants(db: D1Database, roomId: number, endedAt: number): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE rooms SET status = 'finished', ended_at = ?2
       WHERE id = ?1 AND status = 'playing'
         AND NOT EXISTS (SELECT 1 FROM room_members WHERE room_id = rooms.id AND role = 'player' AND state != 'eliminated')`
    )
    .bind(roomId, endedAt)
    .run()
  return changesOf(res) > 0
}

/** Heartbeats are written at most this often per member (every sync would otherwise be a write). */
export const HEARTBEAT_WRITE_MS = 10_000

/** Heartbeat statement (guarded so an up-to-date row is not rewritten); run alone or inside a batch. */
export function touchMemberStatement(db: D1Database, roomId: number, userId: number, now: number): D1PreparedStatement {
  return db
    .prepare('UPDATE room_members SET last_seen_at = ?1 WHERE room_id = ?2 AND user_id = ?3 AND last_seen_at < ?4')
    .bind(now, roomId, userId, now - HEARTBEAT_WRITE_MS)
}

export async function touchMember(db: D1Database, roomId: number, userId: number, now: number): Promise<void> {
  await touchMemberStatement(db, roomId, userId, now).run()
}

/** Writes a client-authoritative progress blob and refreshes the heartbeat. */
export async function saveMemberProgress(
  db: D1Database,
  p: { roomId: number; userId: number; progressJson: string; now: number }
): Promise<void> {
  await db
    .prepare(
      `UPDATE room_members SET progress_json = ?3, last_progress_at = ?4, last_seen_at = ?4
       WHERE room_id = ?1 AND user_id = ?2 AND role = 'player' AND state != 'eliminated'`
    )
    .bind(p.roomId, p.userId, p.progressJson, p.now)
    .run()
}

/** First entry into a client-authoritative match; only one of two simultaneous calls wins. */
export async function markMemberEntered(db: D1Database, roomId: number, userId: number, now: number): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE room_members SET state = 'playing', entered_at = ?3, last_seen_at = ?3
       WHERE room_id = ?1 AND user_id = ?2 AND role = 'player' AND state = 'ready'`
    )
    .bind(roomId, userId, now)
    .run()
  return changesOf(res) > 0
}

/** Optimistic-concurrency write of the public game state. Returns false on a lost race. */
export async function saveGameState(
  db: D1Database,
  roomId: number,
  stateJson: string,
  expectedVersion: number
): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE rooms SET game_state_json = ?, state_version = state_version + 1
       WHERE id = ? AND state_version = ? AND status = 'playing'`
    )
    .bind(stateJson, roomId, expectedVersion)
    .run()
  return changesOf(res) > 0
}

export function loadGameStateRow(
  db: D1Database,
  roomId: number
): Promise<{ game_state_json: string | null; state_version: number } | null> {
  return db
    .prepare('SELECT game_state_json, state_version FROM rooms WHERE id = ?')
    .bind(roomId)
    .first<{ game_state_json: string | null; state_version: number }>()
}

/** Public game state, server-only secret and version, read together (one consistent row). */
export function loadGameAndSecretRow(
  db: D1Database,
  roomId: number
): Promise<{ game_state_json: string | null; secret_json: string | null; state_version: number } | null> {
  return db
    .prepare('SELECT game_state_json, secret_json, state_version FROM rooms WHERE id = ?')
    .bind(roomId)
    .first<{ game_state_json: string | null; secret_json: string | null; state_version: number }>()
}

/**
 * saveGameState that also replaces the room's secret (same version guard). The `before` statements
 * run ahead of the update in the same transaction and must carry that guard themselves.
 */
export async function saveGameAndSecret(
  db: D1Database,
  roomId: number,
  stateJson: string,
  secretJson: string,
  expectedVersion: number,
  before: D1PreparedStatement[] = []
): Promise<boolean> {
  const update = db
    .prepare(
      `UPDATE rooms SET game_state_json = ?, secret_json = ?, state_version = state_version + 1
       WHERE id = ? AND state_version = ? AND status = 'playing'`
    )
    .bind(stateJson, secretJson, roomId, expectedVersion)
  const res = await db.batch([...before, update])
  return changesOf(res[before.length]!) > 0
}

/** Removes members of waiting rooms that stopped sending heartbeats; returns the affected rooms. */
export async function removeIdleWaitingMembers(db: D1Database, cutoff: number): Promise<number[]> {
  const res = await db
    .prepare(
      `DELETE FROM room_members
       WHERE room_id IN (SELECT id FROM rooms WHERE status = 'waiting') AND last_seen_at < ?
       RETURNING room_id`
    )
    .bind(cutoff)
    .all<{ room_id: number }>()
  return [...new Set(rowsOf<{ room_id: number }>(res).map((r) => r.room_id))]
}

/**
 * The whole opportunistic sweep scan in one round trip: removes idle waiting members (returns their rooms),
 * and lists running rooms past their clock (or abandoned without one) and recent finished rooms still to record.
 */
export async function sweepScan(
  db: D1Database,
  now: number,
  idleCutoff: number,
  limit: number
): Promise<{ idleRoomIds: number[]; dueRoomIds: number[] }> {
  const [idle, past, unrecorded] = await db.batch([
    db
      .prepare(
        `DELETE FROM room_members
         WHERE room_id IN (SELECT id FROM rooms WHERE status = 'waiting') AND last_seen_at < ?
         RETURNING room_id`
      )
      .bind(idleCutoff),
    db
      .prepare(
        // Past the clock, or without a clock and no contestant seen since the abandon cutoff.
        `SELECT id FROM rooms WHERE status = 'playing' AND (
           (no_clock = 0 AND started_at + duration_minutes * 60000 <= ?1)
           OR (no_clock = 1 AND NOT EXISTS (
             SELECT 1 FROM room_members m WHERE m.room_id = rooms.id AND m.role = 'player' AND m.last_seen_at >= ?3)))
         ORDER BY id LIMIT ?2`
      )
      .bind(now, limit, now - ABANDONED_ROOM_MS),
    db
      .prepare(
        `SELECT id FROM rooms
         WHERE status = 'finished' AND recorded_at IS NULL AND ended_at >= ? ORDER BY ended_at DESC LIMIT ?`
      )
      .bind(now - UNRECORDED_RETRY_MS, limit),
  ])
  return {
    idleRoomIds: [...new Set(rowsOf<{ room_id: number }>(idle!).map((r) => r.room_id))],
    dueRoomIds: [...new Set([...rowsOf<{ id: number }>(past!), ...rowsOf<{ id: number }>(unrecorded!)].map((r) => r.id))],
  }
}

/** D1 allows 100 bound parameters per statement. */
const CLEANUP_CHUNK = 90

/**
 * Deletes empty non-finished rooms and hands ownerless rooms to a remaining member (contestants
 * first, then the earliest joined). Restricted to `roomIds` when given, else all rooms.
 */
export async function cleanupRooms(db: D1Database, roomIds?: number[]): Promise<void> {
  if (roomIds && roomIds.length === 0) return
  if (roomIds && roomIds.length > CLEANUP_CHUNK) {
    for (let i = 0; i < roomIds.length; i += CLEANUP_CHUNK) await cleanupRooms(db, roomIds.slice(i, i + CLEANUP_CHUNK))
    return
  }
  const scope = roomIds ? ` AND id IN (${placeholders(roomIds.length)})` : ''
  const binds = roomIds ?? []
  await db.batch([
    db
      .prepare(
        `DELETE FROM rooms WHERE status != 'finished'${scope}
         AND NOT EXISTS (SELECT 1 FROM room_members WHERE room_id = rooms.id)`
      )
      .bind(...binds),
    db
      .prepare(
        `UPDATE rooms SET owner_id = (
           SELECT rm.user_id FROM room_members rm WHERE rm.room_id = rooms.id
           ORDER BY (rm.role = 'player') DESC, rm.joined_at ASC, rm.user_id ASC LIMIT 1)
         WHERE status != 'finished'${scope}
           AND (owner_id IS NULL OR NOT EXISTS (
             SELECT 1 FROM room_members rm WHERE rm.room_id = rooms.id AND rm.user_id = rooms.owner_id))`
      )
      .bind(...binds),
  ])
}

// ---------------------------------------------------------------------------------------------
// Listings and lookups
// ---------------------------------------------------------------------------------------------

export interface RoomListRow
  extends Pick<RoomRow, 'id' | 'game_id' | 'name' | 'password_hash' | 'owner_id' | 'status' | 'duration_minutes' | 'created_at' | 'started_at' | 'ended_at'> {
  owner_username: string | null
  owner_display_name: string | null
  owner_avatar_color: string | null
  owner_avatar_updated_at: number | null
  owner_created_at: number | null
  players: number
  spectators: number
}

// Explicit columns: list rows never carry settings, game state, progress or secrets.
const LIST_SELECT = `SELECT r.id, r.game_id, r.name, r.password_hash, r.owner_id, r.status,
    CASE WHEN r.no_clock = 1 THEN 0 ELSE r.duration_minutes END AS duration_minutes,
    r.created_at, r.started_at, r.ended_at,
    o.username AS owner_username, o.display_name AS owner_display_name,
    o.avatar_color AS owner_avatar_color, o.avatar_updated_at AS owner_avatar_updated_at, o.created_at AS owner_created_at,
    (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id AND m.role = 'player') AS players,
    (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id AND m.role = 'spectator') AS spectators
  FROM rooms r LEFT JOIN users o ON o.id = r.owner_id`

/** Finished rooms stay in history but only the latest are listed. */
export const FINISHED_ROOMS_LISTED = 30
const ACTIVE_ROOMS_LISTED = 100

export async function listRooms(
  db: D1Database,
  filter: { gameId?: GameId; status?: RoomStatus; now: number }
): Promise<RoomListRow[]> {
  const gameSql = filter.gameId ? ' AND r.game_id = ?' : ''
  const gameBinds = filter.gameId ? [filter.gameId] : []
  const query = (statusSql: string, limit: number) =>
    db
      .prepare(`${LIST_SELECT} WHERE ${statusSql}${gameSql} ORDER BY r.id DESC LIMIT ${limit}`)
      .bind(...gameBinds)
  const finished = query("r.status = 'finished'", FINISHED_ROOMS_LISTED)
  const waiting = query("r.status = 'waiting'", ACTIVE_ROOMS_LISTED)
  // Running rooms past their clock are about to be finished by the sweep; they are not "playing".
  const playing = db
    .prepare(
      `${LIST_SELECT} WHERE r.status = 'playing' AND (r.no_clock = 1 OR r.started_at + r.duration_minutes * 60000 > ?)${gameSql}
       ORDER BY r.id DESC LIMIT ${ACTIVE_ROOMS_LISTED}`
    )
    .bind(filter.now, ...gameBinds)
  let statements: D1PreparedStatement[]
  if (filter.status === 'finished') statements = [finished]
  else if (filter.status === 'waiting') statements = [waiting]
  else if (filter.status === 'playing') statements = [playing]
  else statements = [waiting, playing, finished]
  const results = await db.batch(statements)
  return results.flatMap((r) => rowsOf<RoomListRow>(r)).sort((a, b) => b.id - a.id)
}

export function getRoomListRow(db: D1Database, id: number): Promise<RoomListRow | null> {
  return db.prepare(`${LIST_SELECT} WHERE r.id = ?`).bind(id).first<RoomListRow>()
}

/** Quick-play candidates: public waiting quick-play rooms of a game with a free seat, fullest first. */
export async function findQuickplayCandidates(
  db: D1Database,
  gameId: GameId,
  maxPlayers: number,
  limit: number
): Promise<number[]> {
  const res = await db
    .prepare(
      `SELECT r.id,
              (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id AND m.role = 'player') AS players,
              (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id) AS members
       FROM rooms r
       WHERE r.game_id = ? AND r.status = 'waiting' AND r.is_quickplay = 1 AND r.password_hash IS NULL
       ORDER BY players DESC, r.id ASC LIMIT 20`
    )
    .bind(gameId)
    .all<{ id: number; players: number; members: number }>()
  return rowsOf<{ id: number; players: number; members: number }>(res)
    .filter((r) => r.players < maxPlayers && r.members < MAX_ROOM_MEMBERS)
    .slice(0, limit)
    .map((r) => r.id)
}

/** Rooms (not finished) the user sits in, newest membership first. */
export async function findUserOpenRooms(
  db: D1Database,
  userId: number
): Promise<Array<{ room_id: number; role: MemberRole; state: MemberState; status: RoomStatus }>> {
  const res = await db
    .prepare(
      `SELECT m.room_id, m.role, m.state, r.status
       FROM room_members m INNER JOIN rooms r ON r.id = m.room_id
       WHERE m.user_id = ? AND r.status != 'finished'
       ORDER BY m.joined_at DESC, m.room_id DESC`
    )
    .bind(userId)
    .all<{ room_id: number; role: MemberRole; state: MemberState; status: RoomStatus }>()
  return rowsOf(res)
}

/** How long a finished room that failed to record is retried by the sweep (reads still retry). */
const UNRECORDED_RETRY_MS = 24 * 60 * 60 * 1000

/** Retention: deletes recorded finished rooms older than the cutoff (members/chat cascade, matches keep history). */
export async function deleteOldFinishedRooms(db: D1Database, cutoff: number, limit: number): Promise<number> {
  const res = await db
    .prepare(
      `DELETE FROM rooms WHERE id IN (
         SELECT id FROM rooms WHERE status = 'finished' AND recorded_at IS NOT NULL AND ended_at < ? LIMIT ?)`
    )
    .bind(cutoff, limit)
    .run()
  return changesOf(res)
}
