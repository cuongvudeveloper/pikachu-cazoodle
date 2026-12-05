// Hashes the questions already in the database: fills normalized_question_hashed and
// normalized_answer_hashed (migration 0015) for every row, including rows that are in no CSV.
// Usage: node scripts/olympia-hash.ts --local|--remote [other `wrangler d1 execute` flags]
// Only rows whose stored hashes are missing or differ are written, so re-running is cheap and picks up
// a changed normalizeText. Nothing is deleted. Same Node requirements as olympia-seed.ts.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { batchStatements, hashText, sqlText } from './olympia-seed.ts'

export interface StoredQuestion {
  id: number
  question: string
  answer: string
  normalized_question_hashed: string
  normalized_answer_hashed: string
}

const DATABASE = 'pikachu-cazoodle'
const PAGE_ROWS = 5000
const USAGE = 'usage: node scripts/olympia-hash.ts --local|--remote [other `wrangler d1 execute` flags]'

/**
 * Multi-row updates for the rows whose stored hashes are out of date. `duplicates` counts the rows
 * that repeat both the question and the answer of an earlier row.
 */
export function buildHashSql(rows: StoredQuestion[]): { sql: string; changed: number; duplicates: number } {
  const seen = new Set<string>()
  const values: string[] = []
  let duplicates = 0
  for (const r of rows) {
    const questionHash = hashText(r.question)
    const answerHash = hashText(r.answer)
    const key = `${questionHash}:${answerHash}`
    if (seen.has(key)) duplicates++
    seen.add(key)
    if (r.normalized_question_hashed !== questionHash || r.normalized_answer_hashed !== answerHash) {
      values.push(`(${r.id}, ${sqlText(questionHash)}, ${sqlText(answerHash)})`)
    }
  }
  const statements = batchStatements(
    'WITH hashed (id, question_hash, answer_hash) AS (VALUES\n',
    values,
    '\n)\nUPDATE olympia_questions SET normalized_question_hashed = hashed.question_hash,' +
      ' normalized_answer_hashed = hashed.answer_hash\nFROM hashed WHERE olympia_questions.id = hashed.id;\n'
  )
  return { sql: statements.join(''), changed: values.length, duplicates }
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const wranglerArgs = (args: string[]): string[] => ['wrangler', 'd1', 'execute', DATABASE, ...args]

/** Reads the whole bank in pages by id. */
function readQuestions(flags: string[]): StoredQuestion[] {
  const rows: StoredQuestion[] = []
  let after = 0
  for (;;) {
    const sql =
      'SELECT id, question, answer, normalized_question_hashed, normalized_answer_hashed FROM olympia_questions' +
      ` WHERE id > ${after} ORDER BY id LIMIT ${PAGE_ROWS}`
    let output: string
    try {
      output = execFileSync('npx', wranglerArgs([...flags, '--json', '--command', sql]), {
        cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['inherit', 'pipe', 'inherit'],
      })
    } catch (error) {
      // With --json, wrangler reports its errors on stdout.
      process.stderr.write(String((error as { stdout?: unknown }).stdout ?? ''))
      throw new Error('could not read olympia_questions (are the migrations applied?)', { cause: error })
    }
    const page = (JSON.parse(output) as Array<{ results: StoredQuestion[] }>)[0]!.results
    rows.push(...page)
    if (page.length < PAGE_ROWS) return rows
    after = page[page.length - 1]!.id
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const flags = process.argv.slice(2)
  if (flags.includes('--local') === flags.includes('--remote')) {
    console.error(USAGE)
    process.exit(1)
  }
  const rows = readQuestions(flags)
  const { sql, changed, duplicates } = buildHashSql(rows)
  if (changed > 0) {
    const outPath = `${root}/.wrangler/olympia-hash.sql`
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, sql)
    // Inherited stdio: wrangler asks for confirmation before a remote file import.
    execFileSync('npx', wranglerArgs([...flags, '--file', outPath]), { cwd: root, stdio: 'inherit' })
  }
  console.log(`olympia hash: ${rows.length} questions, ${changed} updated, ${duplicates} duplicates of an earlier row (kept)`)
}
