// What a Khởi động or Về đích draw costs. D1 limits rows read, so a draw has to jump to its
// candidate ids rather than walk a round, and must not scan the bank to learn its id range.
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { drawQuestion, resetOlympiaBankCache } from '../../src/worker/db/olympia'
import { newPlayer, resetDb, seededRng } from './helpers'

/** Big enough that walking a round cannot be mistaken for a few lookups; round shares as in the real bank. */
const BANK_SIZE = 6000
/** Room for three lookups with their history; walking the smaller round (1,200 rows) is far above it. */
const MAX_DRAW_ROWS = 300
/** Average for a draw aimed at one subject (about 2 % of the ids in Về đích): still below the smaller round. */
const MAX_AIMED_ROWS = 800

async function seedBank(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM olympia_questions'),
    env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
       INSERT INTO olympia_questions (qid, season, match_code, round, subject, question, answer)
       SELECT 'cost-' || i, 9, 'M' || (i / 50),
         CASE WHEN i % 30 < 23 THEN 'KD' WHEN i % 30 < 29 THEN 'VD' ELSE 'VCNV' END,
         'S' || (i % 11), 'Question ' || i, 'Answer ' || i FROM n`
    ).bind(BANK_SIZE),
  ])
  resetOlympiaBankCache()
}

interface Query {
  sql: string
  rowsRead: number
}

/** A D1 handle that notes the rows each query read. first() runs as all(), which reports them. */
function meteredDb(): { db: D1Database; queries: Query[] } {
  const queries: Query[] = []
  const wrap = (sql: string, statement: D1PreparedStatement): unknown => {
    const all = async () => {
      const res = await statement.all()
      queries.push({ sql, rowsRead: res.meta.rows_read })
      return res
    }
    return {
      bind: (...values: unknown[]) => wrap(sql, statement.bind(...values)),
      all,
      first: async () => (await all()).results[0] ?? null,
    }
  }
  const db = { prepare: (sql: string) => wrap(sql, env.DB.prepare(sql)) } as unknown as D1Database
  return { db, queries }
}

const totalRows = (queries: Query[]): number => queries.reduce((sum, q) => sum + q.rowsRead, 0)

beforeEach(async () => {
  await resetDb()
  await seedBank()
})

describe('what a draw reads', () => {
  it.each(['KD', 'VD'] as const)('%s: jumps to its candidates instead of walking the round', async (round) => {
    const rng = seededRng(1)
    await drawQuestion(env.DB, round, [], rng) // reads the id range, which then stays cached
    const { db, queries } = meteredDb()

    expect(await drawQuestion(db, round, [], rng)).not.toBeNull()

    expect(totalRows(queries)).toBeLessThan(MAX_DRAW_ROWS)
  })

  it.each(['KD', 'VD'] as const)('%s: stays that cheap when every question has been seen', async (round) => {
    const player = await newPlayer()
    await env.DB.prepare('INSERT INTO olympia_seen (user_id, question_id, seen_at) SELECT ?, id, ? FROM olympia_questions')
      .bind(player.id, Date.now())
      .run()
    const rng = seededRng(2)
    await drawQuestion(env.DB, round, [], rng)
    const { db, queries } = meteredDb()

    expect(await drawQuestion(db, round, [], rng, { userIds: [player.id], now: Date.now() })).not.toBeNull()

    expect(queries).toHaveLength(3) // every lookup was needed: the worst case
    expect(totalRows(queries)).toBeLessThan(MAX_DRAW_ROWS)
  })

  it.each(['KD', 'VD'] as const)('%s: stays affordable when aimed at one subject', async (round) => {
    const rng = seededRng(5)
    await drawQuestion(env.DB, round, [], rng)
    const { db, queries } = meteredDb()

    for (let i = 0; i < 40; i++) {
      expect((await drawQuestion(db, round, [], rng, undefined, { taken: [], wanted: ['S3'] }))!.subject).toBe('S3')
    }

    expect(totalRows(queries) / 40).toBeLessThan(MAX_AIMED_ROWS)
  })

  it('learns the id range without scanning the bank', async () => {
    const { db, queries } = meteredDb()

    await drawQuestion(db, 'KD', [], seededRng(3))

    const range = queries.filter((q) => q.sql.includes('MIN(id)'))
    expect(range).toHaveLength(1)
    expect(range[0]!.rowsRead).toBeLessThan(10)
  })

  it('finds nothing in an empty bank', async () => {
    await env.DB.prepare('DELETE FROM olympia_questions').run()
    resetOlympiaBankCache()

    expect(await drawQuestion(env.DB, 'KD', [], seededRng(4))).toBeNull()
  })
})
