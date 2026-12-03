// Olympia question bank (olympia_questions, migration 0006). SQL only.
//
// Random draws are uniform and cheap: a batch of random ids is looked up by primary key and the
// rows of the wanted round are kept (rejection sampling), so a draw reads a few dozen rows instead
// of scanning the round. Only when that keeps missing (tiny banks, e.g. tests) does it fall back to
// a scan of the round.
import type { DrawnQuestion } from '../../shared/games/olympia/types'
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
/** Candidates per lookup: KD is ~77 % of the bank, VD ~20 %, VCNV ~4 %. */
const BATCH: Record<'KD' | 'VD' | 'VCNV', number> = { KD: 8, VD: 24, VCNV: 80 }
const LOOKUPS = 3
/** Rows of one match are seeded together; its VCNV rows sit within this many ids of each other. */
const MATCH_SPAN = 60

/** The id range is re-read after this long, so a bank (re)seeded while the isolate lives is picked up. */
const RANGE_TTL_MS = 60_000

let idRange: { lo: number; hi: number; at: number } | null = null

async function range(db: D1Database): Promise<{ lo: number; hi: number } | null> {
  if (idRange && Date.now() - idRange.at < RANGE_TTL_MS) return idRange
  const r = await db.prepare('SELECT MIN(id) AS lo, MAX(id) AS hi FROM olympia_questions').first<{ lo: number | null; hi: number | null }>()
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

async function sampleRound(db: D1Database, round: 'KD' | 'VD' | 'VCNV', exclude: ReadonlySet<number>, rng: Rng): Promise<BankRow | null> {
  const r = await range(db)
  if (!r) return null
  const span = r.hi - r.lo + 1
  for (let i = 0; i < LOOKUPS; i++) {
    const ids = Array.from({ length: BATCH[round] }, () => r.lo + Math.floor(rng() * span)).filter((id) => !exclude.has(id))
    if (ids.length === 0) continue
    const res = await db
      .prepare(`SELECT ${COLUMNS} FROM olympia_questions WHERE round = ? AND id IN (${placeholders(ids.length)})`)
      .bind(round, ...ids)
      .all<BankRow>()
    const byId = new Map(rowsOf<BankRow>(res).map((row) => [row.id, row]))
    // Keep the random order of the candidates, not the order SQLite returned them in.
    for (const id of ids) {
      const hit = byId.get(id)
      if (hit) return hit
    }
  }
  // Fallback: the first unused row of the round after a random id, wrapping around.
  const start = r.lo + Math.floor(rng() * span)
  const notIn = exclude.size ? ` AND id NOT IN (${placeholders(exclude.size)})` : ''
  const sql = `SELECT ${COLUMNS} FROM olympia_questions WHERE round = ? AND id >= ?${notIn} ORDER BY id LIMIT 1`
  const wrap = `SELECT ${COLUMNS} FROM olympia_questions WHERE round = ?${notIn} ORDER BY id LIMIT 1`
  return (
    (await db.prepare(sql).bind(round, start, ...exclude).first<BankRow>()) ??
    (await db.prepare(wrap).bind(round, ...exclude).first<BankRow>())
  )
}

/** A random unused Khởi động or Về đích question; null when the bank has none left. */
export async function drawQuestion(db: D1Database, round: 'KD' | 'VD', used: readonly number[], rng: Rng): Promise<DrawnQuestion | null> {
  const row = await sampleRound(db, round, new Set(used), rng)
  return row ? toDrawn(row) : null
}

/** Row number of a VCNV question id ('26-Final-VCNV-3' -> 3); null when it has none. */
export function vcnvRowOf(qid: string): number | null {
  const m = /-VCNV-(\d+)$/.exec(qid)
  const n = m ? Number(m[1]) : NaN
  return n >= 1 && n <= 5 ? n : null
}

/**
 * The VCNV rows of one random match of the bank (rows 1-4 and the centre tile 5 when present).
 * Matches with fewer than two numbered rows are skipped; null when none is found.
 */
export async function drawObstacle(db: D1Database, used: readonly number[], rng: Rng): Promise<Array<DrawnQuestion & { row: number }> | null> {
  const exclude = new Set(used)
  for (let attempt = 0; attempt < 4; attempt++) {
    const seed = await sampleRound(db, 'VCNV', exclude, rng)
    if (!seed) return null
    const res = await db
      .prepare(
        `SELECT ${COLUMNS} FROM olympia_questions
         WHERE id BETWEEN ? AND ? AND round = 'VCNV' AND season = ? AND match_code = ?`
      )
      .bind(seed.id - MATCH_SPAN, seed.id + MATCH_SPAN, seed.season, seed.match_code)
      .all<BankRow>()
    const rows = new Map<number, DrawnQuestion & { row: number }>()
    for (const r of rowsOf<BankRow>(res)) {
      exclude.add(r.id)
      const row = vcnvRowOf(r.qid)
      if (row !== null && !rows.has(row) && !used.includes(r.id)) rows.set(row, { ...toDrawn(r), row })
    }
    const numbered = [...rows.values()].filter((r) => r.row <= 4)
    if (numbered.length >= 2) return [...rows.values()]
  }
  return null
}
