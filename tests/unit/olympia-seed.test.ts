import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildSeedSql, parseCsv, parseQuestions } from '../../scripts/olympia-seed'

const HEADER = 'qid,season,match,round,subject,question,answer'

describe('olympia seed', () => {
  it('parses quoted fields with commas, doubled quotes and newlines', () => {
    expect(parseCsv('a,"b, c","say ""hi""\nthere"\r\nx,y,z\n')).toEqual([
      ['a', 'b, c', 'say "hi"\nthere'],
      ['x', 'y', 'z'],
    ])
  })

  it('validates rows and rejects duplicates and unknown rounds', () => {
    const ok = `${HEADER}\n1-M-KD-1,1,M,KD,Math,"1+1?",2\n`
    expect(parseQuestions(ok)).toEqual([
      { qid: '1-M-KD-1', season: 1, matchCode: 'M', round: 'KD', subject: 'Math', question: '1+1?', answer: '2' },
    ])
    expect(() => parseQuestions(`${ok}1-M-KD-1,1,M,KD,Math,q,a\n`)).toThrow(/duplicate/)
    expect(() => parseQuestions(`${HEADER}\n1-M-TT-1,1,M,TT,Math,q,a\n`)).toThrow(/bad round/)
    expect(() => parseQuestions('id,q\n')).toThrow(/header/)
  })

  it('escapes quotes and keeps each statement under the D1 size limit', () => {
    const qs = Array.from({ length: 2000 }, (_, i) => ({
      qid: `q${i}`, season: 1, matchCode: 'M', round: 'KD' as const, subject: 'S', question: `it's ${'x'.repeat(200)}`, answer: 'a',
    }))
    const sql = buildSeedSql(qs)
    expect(sql).toContain("'it''s ")
    const statements = sql.split(';\n').filter(Boolean)
    expect(statements.length).toBeGreaterThan(1)
    for (const s of statements) expect(Buffer.byteLength(s)).toBeLessThan(100_000)
  })

  it('the bundled question bank parses cleanly', () => {
    const qs = parseQuestions(readFileSync(resolve(import.meta.dirname, '../../data/olympia/questions.csv'), 'utf8'))
    expect(qs.length).toBe(21649)
    expect(new Set(qs.map((q) => q.round))).toEqual(new Set(['KD', 'VCNV', 'VD']))
  })
})
