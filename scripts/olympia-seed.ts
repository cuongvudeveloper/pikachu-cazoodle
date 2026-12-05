// Builds an idempotent, de-duplicating SQL seed for the olympia_questions table from
// data/olympia/questions_reviewed.csv.
// Usage: node scripts/olympia-seed.ts [csvPath] [outPath]
// The npm scripts db:seed:olympia:local / :remote run this and pass the output to
// `wrangler d1 execute --file`. Node 24 runs this file directly (type stripping), so it uses only
// erasable TypeScript syntax and Node built-ins.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export interface OlympiaQuestion {
  qid: string
  season: number
  matchCode: string
  round: 'KD' | 'VCNV' | 'VD'
  subject: string
  question: string
  answer: string
  /** "|"-separated A-Z0-9 forms. */
  acceptedAnswers: string
  /** ";"-separated groups of "|"-separated keywords; may be empty. */
  requiredKeywords: string
}

const HEADER = ['qid', 'season', 'match', 'round', 'subject', 'question', 'answer', 'accepted_answers', 'required_keywords']
const KEY_FORMAT = /^[A-Z0-9]*(?:\|[A-Z0-9]+)*$/
const KEYWORDS_FORMAT = /^(?:[A-Z0-9|]+(?:;[A-Z0-9|]+)*)?$/
const ROUNDS = new Set(['KD', 'VCNV', 'VD'])
// D1 rejects a single SQL statement above 100 KB; stay well below it.
const MAX_STATEMENT_BYTES = 80_000

/** RFC 4180 CSV parser: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0
  for (; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (quoted) throw new Error('CSV ends inside a quoted field')
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/** Parses and validates the question CSV. Throws on the first malformed row or duplicate qid. */
export function parseQuestions(text: string): OlympiaQuestion[] {
  const [header, ...rows] = parseCsv(text).filter((r) => !(r.length === 1 && r[0] === ''))
  if (!header || header.join(',') !== HEADER.join(',')) throw new Error(`unexpected header: ${header?.join(',')}`)
  const seen = new Set<string>()
  return rows.map((r, n) => {
    const line = n + 2
    if (r.length !== HEADER.length) throw new Error(`row ${line}: expected ${HEADER.length} fields, got ${r.length}`)
    const [qid, season, matchCode, round, subject, question, answer, acceptedAnswers, requiredKeywords] = r.map((v) => v.trim())
    if (!qid || seen.has(qid)) throw new Error(`row ${line}: missing or duplicate qid "${qid}"`)
    seen.add(qid)
    if (!/^\d+$/.test(season)) throw new Error(`row ${line}: bad season "${season}"`)
    if (!ROUNDS.has(round)) throw new Error(`row ${line}: bad round "${round}"`)
    if (!matchCode || !subject || !question || !answer) throw new Error(`row ${line}: empty field`)
    if (!KEY_FORMAT.test(acceptedAnswers)) throw new Error(`row ${line}: bad accepted_answers`)
    if (!KEYWORDS_FORMAT.test(requiredKeywords)) throw new Error(`row ${line}: bad required_keywords`)
    return {
      qid, season: Number(season), matchCode, round: round as OlympiaQuestion['round'], subject, question, answer, acceptedAnswers, requiredKeywords,
    }
  })
}

/**
 * The form of a question or answer text that is compared for de-duplication: NFC, lowercase, single
 * spaces, without double quotes, list commas and closing punctuation (kept when the text is nothing
 * else). Diacritics, symbols, decimal commas, apostrophes and "!" (factorial) stay, because they can
 * change the meaning. Not the grading normalizeAnswer, which reduces answers such as "π" to nothing.
 */
export function normalizeText(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/["“”«»]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/,(?=\s)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(?<=[^ .?:;…])[ .?:;…]+$/, '')
}

/** SHA-256 (hex) of the normalized text, stored in the normalized_*_hashed columns. */
export function hashText(text: string): string {
  return createHash('sha256').update(normalizeText(text)).digest('hex')
}

export const sqlText = (s: string): string => `'${s.replaceAll("'", "''")}'`

/** Splits value tuples into `head ... tail` statements, each under MAX_STATEMENT_BYTES. */
export function batchStatements(head: string, rows: string[], tail: string): string[] {
  const statements: string[] = []
  let values: string[] = []
  let bytes = 0
  const flush = () => {
    if (values.length) statements.push(head + values.join(',\n') + tail)
    values = []
    bytes = 0
  }
  for (const v of rows) {
    const size = Buffer.byteLength(v) + 2
    if (bytes + size > MAX_STATEMENT_BYTES - Buffer.byteLength(head + tail)) flush()
    values.push(v)
    bytes += size
  }
  flush()
  return statements
}

const COLUMNS =
  'qid, season, match_code, round, subject, question, answer, accepted_answers, required_keywords, normalized_question_hashed, normalized_answer_hashed'

/**
 * Multi-row upserts on qid, each statement under MAX_STATEMENT_BYTES. A qid that is new to the bank
 * is skipped when another row already holds both its question hash and its answer hash. VCNV rows are
 * always inserted: each one is a numbered row of its match's obstacle.
 */
export function buildSeedSql(questions: OlympiaQuestion[]): string {
  const head = `WITH incoming (${COLUMNS}) AS (VALUES\n`
  const tail =
    `\n)\nINSERT INTO olympia_questions (${COLUMNS})\nSELECT ${COLUMNS} FROM incoming AS i\n` +
    "WHERE i.round = 'VCNV'\n" +
    '  OR EXISTS (SELECT 1 FROM olympia_questions AS q WHERE q.qid = i.qid)\n' +
    '  OR NOT EXISTS (SELECT 1 FROM olympia_questions AS q WHERE q.normalized_question_hashed = i.normalized_question_hashed' +
    ' AND q.normalized_answer_hashed = i.normalized_answer_hashed)\n' +
    'ON CONFLICT (qid) DO UPDATE SET season = excluded.season, match_code = excluded.match_code, round = excluded.round,' +
    ' subject = excluded.subject, question = excluded.question, answer = excluded.answer,' +
    ' accepted_answers = excluded.accepted_answers, required_keywords = excluded.required_keywords,' +
    ' normalized_question_hashed = excluded.normalized_question_hashed,' +
    ' normalized_answer_hashed = excluded.normalized_answer_hashed;\n'

  // A statement does not see its own inserts, so a duplicate within the file goes into a later
  // statement, after its first occurrence. VCNV rows keep their place to stay next to their match.
  const seen = new Set<string>()
  const first: string[] = []
  const repeats: string[] = []
  for (const q of questions) {
    const questionHash = hashText(q.question)
    const answerHash = hashText(q.answer)
    const key = `${questionHash}:${answerHash}`
    const v = `(${sqlText(q.qid)}, ${q.season}, ${sqlText(q.matchCode)}, ${sqlText(q.round)}, ${sqlText(q.subject)}, ${sqlText(q.question)}, ${sqlText(q.answer)}, ${sqlText(q.acceptedAnswers)}, ${sqlText(q.requiredKeywords)}, ${sqlText(questionHash)}, ${sqlText(answerHash)})`
    ;(q.round !== 'VCNV' && seen.has(key) ? repeats : first).push(v)
    seen.add(key)
  }

  return [first, repeats].flatMap((rows) => batchStatements(head, rows, tail)).join('')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const csvPath = resolve(process.argv[2] ?? `${root}/data/olympia/questions_reviewed.csv`)
  const outPath = resolve(process.argv[3] ?? `${root}/.wrangler/olympia-seed.sql`)
  const questions = parseQuestions(readFileSync(csvPath, 'utf8'))
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, buildSeedSql(questions))
  console.log(`olympia seed: ${questions.length} questions -> ${outPath}`)
}
