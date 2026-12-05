// Olympia question bank (olympia_questions, migration 0006) and who has seen what (olympia_seen,
// migration 0012). SQL only.
//
// A draw takes the users it is for and avoids what any of them saw in the last SEEN_COOLDOWN_MS.
// When every candidate was seen, the one seen longest ago is reused, so history never ends a round.
// A Khởi động or Về đích draw also takes a SubjectWish. By weight: no subject the contestant already
// had, then an unseen question, then a subject the others had. None of them ever ends a round.
//
// Khởi động and Về đích draws are uniform and cheap: a batch of random ids is looked up by primary
// key and the rows of the wanted round and subjects are kept (rejection sampling), so a draw reads
// rows by the dozen or hundred instead of walking the round. A subject too rare to be hit is read
// through the (round, subject) index. Only when everything misses (tiny banks, e.g. tests) does a
// draw fall back to the first unused row after a random id, which ignores history. Playable
// obstacles are few and scattered over the bank, so a VCNV draw reads every obstacle row and picks
// among whole matches.
import type { DrawnQuestion, SubjectWish } from '../../shared/games/olympia/types'
import { placeholders, rowsOf } from './util'

type Rng = () => number

interface BankRow {
  id: number
  qid: string
  season: number
  match_code: string
  subject: string
  question: string
  answer: string
  accepted_answers: string
  required_keywords: string
}

const COLUMNS = 'id, qid, season, match_code, subject, question, answer, accepted_answers, required_keywords'
/** Candidates per lookup: KD is ~77 % of the bank, VD ~20 %. */
const BATCH: Record<'KD' | 'VD', number> = { KD: 8, VD: 24 }
/** Size of each lookup of a draw, in batches. */
const LOOKUPS: readonly number[] = [1, 1, 1]
/** The same when the draw is limited by subject: they grow, as one subject can be under 1 % of the bank. */
const SUBJECT_LOOKUPS: readonly number[] = [1, 4, 16, 64]
/** A sighting stops counting against a draw after this long. */
export const SEEN_COOLDOWN_MS = 30 * 24 * 60 * 60_000

/** Whose history a draw avoids. */
export interface DrawHistory {
  userIds: readonly number[]
  now: number
}

const NO_HISTORY: DrawHistory = { userIds: [], now: 0 }
const ANY_SUBJECT: SubjectWish = { taken: [], wanted: [] }

/** A bank row with the latest sighting that still counts; null when unseen. */
interface SeenRow extends BankRow {
  seen_at: number | null
}

/** The `seen_at` column of a bank query aliased q, and its bound values. */
function seenAtColumn(history: DrawHistory): { sql: string; binds: number[] } {
  return {
    sql: `(SELECT MAX(s.seen_at) FROM olympia_seen s
      WHERE s.question_id = q.id AND s.user_id IN (${placeholders(history.userIds.length)}) AND s.seen_at > ?) AS seen_at`,
    binds: [...history.userIds, history.now - SEEN_COOLDOWN_MS],
  }
}

/** The id range is re-read after this long, so a bank (re)seeded while the isolate lives is picked up. */
const RANGE_TTL_MS = 60_000

let idRange: { lo: number; hi: number; at: number } | null = null

async function range(db: D1Database): Promise<{ lo: number; hi: number } | null> {
  if (idRange && Date.now() - idRange.at < RANGE_TTL_MS) return idRange
  // Two subqueries on purpose: SQLite answers a lone MIN or MAX from one row, but scans the table
  // when one select asks for both.
  const r = await db
    .prepare('SELECT (SELECT MIN(id) FROM olympia_questions) AS lo, (SELECT MAX(id) FROM olympia_questions) AS hi')
    .first<{ lo: number | null; hi: number | null }>()
  if (r?.lo == null || r.hi == null) return null
  idRange = { lo: r.lo, hi: r.hi, at: Date.now() }
  return idRange
}

/** Forgets the cached id range (tests reseed the bank). */
export function resetOlympiaBankCache(): void {
  idRange = null
}

function toDrawn(r: BankRow): DrawnQuestion {
  return { id: r.id, subject: r.subject, question: r.question, answer: r.answer, accepted: r.accepted_answers, keywords: r.required_keywords }
}

/** Subjects a query is limited to; null for any. */
type SubjectFilter = { only: readonly string[] } | { not: readonly string[] } | null

/** The condition for a filter. Its unary + keeps SQLite off the (round, subject) index. */
function subjectClause(filter: SubjectFilter): { sql: string; binds: string[] } {
  if (!filter) return { sql: '', binds: [] }
  const [operator, subjects] = 'only' in filter ? ['IN', filter.only] : ['NOT IN', filter.not]
  return { sql: ` AND +subject ${operator} (SELECT value FROM json_each(?))`, binds: [JSON.stringify(subjects)] }
}

/** What a search came up with: an unseen row, and the row seen longest ago among the seen ones. */
interface Found {
  fresh: BankRow | null
  oldest: { row: BankRow; at: number } | null
}

const NOTHING: Found = { fresh: null, oldest: null }

function older(oldest: Found['oldest'], row: SeenRow): Found['oldest'] {
  if (row.seen_at === null || (oldest && oldest.at <= row.seen_at)) return oldest
  return { row, at: row.seen_at }
}

/** Rejection sampling: looks up batches of random ids until one holds an unseen row that qualifies. */
async function lookUp(db: D1Database, round: 'KD' | 'VD', filter: SubjectFilter, exclude: ReadonlySet<number>, history: DrawHistory, rng: Rng): Promise<Found> {
  const r = await range(db)
  if (!r) return NOTHING
  const span = r.hi - r.lo + 1
  const seen = seenAtColumn(history)
  const subjects = subjectClause(filter)
  let oldest: Found['oldest'] = null
  for (const batches of filter ? SUBJECT_LOOKUPS : LOOKUPS) {
    const ids = Array.from({ length: BATCH[round] * batches }, () => r.lo + Math.floor(rng() * span)).filter((id) => !exclude.has(id))
    if (ids.length === 0) continue
    // The unary + is deliberate: it keeps SQLite off the round index, which would walk the whole
    // round, so the candidates are looked up by primary key. They travel as JSON because a batch
    // can exceed D1's limit of 100 bound parameters.
    const res = await db
      .prepare(`SELECT ${COLUMNS}, ${seen.sql} FROM olympia_questions q WHERE +round = ? AND id IN (SELECT value FROM json_each(?))${subjects.sql}`)
      .bind(...seen.binds, round, JSON.stringify(ids), ...subjects.binds)
      .all<SeenRow>()
    const byId = new Map(rowsOf<SeenRow>(res).map((row) => [row.id, row]))
    // Keep the random order of the candidates, not the order SQLite returned them in.
    for (const id of ids) {
      const hit = byId.get(id)
      if (!hit) continue
      if (hit.seen_at === null) return { fresh: hit, oldest }
      oldest = older(oldest, hit)
    }
  }
  return { fresh: null, oldest }
}

/** Reads every row of some subjects through the index: for subjects too rare to be hit by chance. */
async function readSubjects(db: D1Database, round: 'KD' | 'VD', subjects: readonly string[], exclude: ReadonlySet<number>, history: DrawHistory, rng: Rng): Promise<Found> {
  const seen = seenAtColumn(history)
  const res = await db
    .prepare(`SELECT ${COLUMNS}, ${seen.sql} FROM olympia_questions q WHERE round = ? AND subject IN (SELECT value FROM json_each(?))`)
    .bind(...seen.binds, round, JSON.stringify(subjects))
    .all<SeenRow>()
  const rows = rowsOf<SeenRow>(res).filter((row) => !exclude.has(row.id))
  const unseen = rows.filter((row) => row.seen_at === null)
  return { fresh: unseen[Math.floor(rng() * unseen.length)] ?? null, oldest: rows.reduce(older, null) }
}

/** The first row not in `exclude` after a random id, wrapping around. Ignores history. */
async function firstAfter(db: D1Database, round: 'KD' | 'VD', filter: SubjectFilter, exclude: ReadonlySet<number>, rng: Rng): Promise<BankRow | null> {
  const r = await range(db)
  if (!r) return null
  const start = r.lo + Math.floor(rng() * (r.hi - r.lo + 1))
  const subjects = subjectClause(filter)
  const notIn = exclude.size ? ` AND id NOT IN (${placeholders(exclude.size)})` : ''
  const sql = `SELECT ${COLUMNS} FROM olympia_questions WHERE round = ?${subjects.sql} AND id >= ?${notIn} ORDER BY id LIMIT 1`
  const wrap = `SELECT ${COLUMNS} FROM olympia_questions WHERE round = ?${subjects.sql}${notIn} ORDER BY id LIMIT 1`
  return (
    (await db.prepare(sql).bind(round, ...subjects.binds, start, ...exclude).first<BankRow>()) ??
    (await db.prepare(wrap).bind(round, ...subjects.binds, ...exclude).first<BankRow>())
  )
}

async function pickRow(db: D1Database, round: 'KD' | 'VD', exclude: ReadonlySet<number>, history: DrawHistory, wish: SubjectWish, rng: Rng): Promise<BankRow | null> {
  // A subject the others had and this contestant has not.
  let shared = NOTHING
  if (wish.wanted.length) {
    shared = await lookUp(db, round, { only: wish.wanted }, exclude, history, rng)
    if (!shared.fresh && !shared.oldest) shared = await readSubjects(db, round, wish.wanted, exclude, history, rng)
    if (shared.fresh) return shared.fresh
  }
  // Else any subject new to this contestant.
  const untaken: SubjectFilter = wish.taken.length ? { not: wish.taken } : null
  const other = await lookUp(db, round, untaken, exclude, history, rng)
  if (other.fresh) return other.fresh
  // Everything found was seen: reuse the oldest, of the shared subjects if possible.
  const reused = shared.oldest ?? other.oldest
  if (reused) return reused.row
  // The lookups found nothing at all (tiny banks).
  const scanned = await firstAfter(db, round, untaken, exclude, rng)
  if (scanned) return scanned
  // No subject new to the contestant is left: repeat one.
  return untaken ? pickRow(db, round, exclude, history, ANY_SUBJECT, rng) : null
}

/** A random Khởi động or Về đích question not in `used`; null when the bank has none left. */
export async function drawQuestion(
  db: D1Database,
  round: 'KD' | 'VD',
  used: readonly number[],
  rng: Rng,
  history: DrawHistory = NO_HISTORY,
  subjects: SubjectWish = ANY_SUBJECT
): Promise<DrawnQuestion | null> {
  const row = await pickRow(db, round, new Set(used), history, subjects, rng)
  return row ? toDrawn(row) : null
}

/** Row number of a VCNV question id ('26-Final-VCNV-3' -> 3); null when it has none. */
export function vcnvRowOf(qid: string): number | null {
  const m = /-VCNV-(\d+)$/.exec(qid)
  const n = m ? Number(m[1]) : NaN
  return n >= 1 && n <= 5 ? n : null
}

interface Obstacle {
  rows: Map<number, DrawnQuestion & { row: number }>
  /** Latest sighting of any of its rows; 0 when unseen. */
  seenAt: number
}

/**
 * The VCNV rows of one match of the bank (rows 1-4 and the centre tile 5 when present): a random
 * match with no row seen, else the one seen longest ago. Matches with fewer than two numbered rows
 * are never picked; null when no other is left.
 */
export async function drawObstacle(
  db: D1Database,
  used: readonly number[],
  rng: Rng,
  history: DrawHistory = NO_HISTORY
): Promise<Array<DrawnQuestion & { row: number }> | null> {
  const seen = seenAtColumn(history)
  const res = await db
    .prepare(`SELECT ${COLUMNS}, ${seen.sql} FROM olympia_questions q WHERE round = 'VCNV' ORDER BY id`)
    .bind(...seen.binds)
    .all<SeenRow>()
  const exclude = new Set(used)
  const matches = new Map<string, Obstacle>()
  for (const r of rowsOf<SeenRow>(res)) {
    const key = `${r.season}|${r.match_code}`
    const match: Obstacle = matches.get(key) ?? { rows: new Map(), seenAt: 0 }
    matches.set(key, match)
    match.seenAt = Math.max(match.seenAt, r.seen_at ?? 0)
    const row = vcnvRowOf(r.qid)
    if (row !== null && !match.rows.has(row) && !exclude.has(r.id)) match.rows.set(row, { ...toDrawn(r), row })
  }
  const playable = [...matches.values()].filter((m) => [...m.rows.keys()].filter((row) => row <= 4).length >= 2)
  const oldest = Math.min(...playable.map((m) => m.seenAt))
  const pool = playable.filter((m) => m.seenAt === oldest)
  const pick = pool[Math.floor(rng() * pool.length)]
  return pick ? [...pick.rows.values()] : null
}

/**
 * Remembers that `userIds` saw `questionIds`. Run it in the batch that saves the state which drew
 * them, ahead of the update: it writes only while the room still has the `version` being replaced,
 * so a draw that loses that race leaves no trace. Ids of deleted accounts are skipped. The lists
 * travel as JSON to stay within D1's limit of 100 bound parameters.
 */
export function recordSeenStatement(
  db: D1Database,
  p: { roomId: number; version: number; userIds: readonly number[]; questionIds: readonly number[]; now: number }
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO olympia_seen (user_id, question_id, seen_at)
       SELECT u.id, j.value, ?3 FROM users u, json_each(?2) j
       WHERE u.id IN (SELECT value FROM json_each(?1))
         AND EXISTS (SELECT 1 FROM rooms WHERE id = ?4 AND state_version = ?5 AND status = 'playing')
       ON CONFLICT (user_id, question_id) DO UPDATE SET seen_at = excluded.seen_at`
    )
    .bind(JSON.stringify(p.userIds), JSON.stringify(p.questionIds), p.now, p.roomId, p.version)
}

/** Deletes the sightings that no longer count against any draw. */
export async function purgeExpiredOlympiaSeen(db: D1Database, now: number): Promise<void> {
  await db.prepare('DELETE FROM olympia_seen WHERE seen_at <= ?').bind(now - SEEN_COOLDOWN_MS).run()
}
