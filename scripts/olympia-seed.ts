// Builds an idempotent SQL seed for the olympia_questions table from data/olympia/questions_reviewed.csv.
// Usage: node scripts/olympia-seed.ts [csvPath] [outPath]
// The npm scripts db:seed:olympia:local / :remote run this and pass the output to
// `wrangler d1 execute --file`. Node 24 runs this file directly (type stripping), so it uses only
// erasable TypeScript syntax and Node built-ins.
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

const sqlText = (s: string): string => `'${s.replaceAll("'", "''")}'`

/** Multi-row upserts on qid, each statement under MAX_STATEMENT_BYTES. */
export function buildSeedSql(questions: OlympiaQuestion[]): string {
  const head =
    'INSERT INTO olympia_questions (qid, season, match_code, round, subject, question, answer, accepted_answers, required_keywords) VALUES\n'
  const tail =
    '\nON CONFLICT (qid) DO UPDATE SET season = excluded.season, match_code = excluded.match_code, round = excluded.round,' +
    ' subject = excluded.subject, question = excluded.question, answer = excluded.answer,' +
    ' accepted_answers = excluded.accepted_answers, required_keywords = excluded.required_keywords;\n'
  const statements: string[] = []
  let values: string[] = []
  let bytes = 0
  const flush = () => {
    if (values.length) statements.push(head + values.join(',\n') + tail)
    values = []
    bytes = 0
  }
  for (const q of questions) {
    const v = `(${sqlText(q.qid)}, ${q.season}, ${sqlText(q.matchCode)}, ${sqlText(q.round)}, ${sqlText(q.subject)}, ${sqlText(q.question)}, ${sqlText(q.answer)}, ${sqlText(q.acceptedAnswers)}, ${sqlText(q.requiredKeywords)})`
    const size = Buffer.byteLength(v) + 2
    if (bytes + size > MAX_STATEMENT_BYTES - head.length - tail.length) flush()
    values.push(v)
    bytes += size
  }
  flush()
  return statements.join('')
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
