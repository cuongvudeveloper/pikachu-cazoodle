import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildSeedSql, parseCsv, parseQuestions } from '../../scripts/olympia-seed'
import { isCorrectAnswer } from '../../src/shared/games/olympia/answer'

const HEADER = 'qid,season,match,round,subject,question,answer,accepted_answers,required_keywords'

describe('olympia seed', () => {
  it('parses quoted fields with commas, doubled quotes and newlines', () => {
    expect(parseCsv('a,"b, c","say ""hi""\nthere"\r\nx,y,z\n')).toEqual([
      ['a', 'b, c', 'say "hi"\nthere'],
      ['x', 'y', 'z'],
    ])
  })

  it('validates rows and rejects duplicates and unknown rounds', () => {
    const ok = `${HEADER}\n1-M-KD-1,1,M,KD,Math,"1+1?",2,2|HAI,\n`
    expect(parseQuestions(ok)).toEqual([
      { qid: '1-M-KD-1', season: 1, matchCode: 'M', round: 'KD', subject: 'Math', question: '1+1?', answer: '2', acceptedAnswers: '2|HAI', requiredKeywords: '' },
    ])
    expect(() => parseQuestions(`${ok}1-M-KD-1,1,M,KD,Math,q,a,A,\n`)).toThrow(/duplicate/)
    expect(() => parseQuestions(`${HEADER}\n1-M-TT-1,1,M,TT,Math,q,a,A,\n`)).toThrow(/bad round/)
    expect(() => parseQuestions(`${HEADER}\n1-M-KD-1,1,M,KD,Math,q,a,Hai,\n`)).toThrow(/accepted_answers/)
    expect(() => parseQuestions(`${HEADER}\n1-M-KD-1,1,M,KD,Math,q,a,A,B;;C\n`)).toThrow(/required_keywords/)
    expect(() => parseQuestions('id,q\n')).toThrow(/header/)
  })

  it('escapes quotes and keeps each statement under the D1 size limit', () => {
    const qs = Array.from({ length: 2000 }, (_, i) => ({
      qid: `q${i}`, season: 1, matchCode: 'M', round: 'KD' as const, subject: 'S', question: `it's ${'x'.repeat(200)}`, answer: 'a', acceptedAnswers: 'A', requiredKeywords: '',
    }))
    const sql = buildSeedSql(qs)
    expect(sql).toContain("'it''s ")
    const statements = sql.split(';\n').filter(Boolean)
    expect(statements.length).toBeGreaterThan(1)
    for (const s of statements) expect(Buffer.byteLength(s)).toBeLessThan(100_000)
  })

  it('the bundled question bank parses cleanly', () => {
    const qs = parseQuestions(readFileSync(resolve(import.meta.dirname, '../../data/olympia/questions_reviewed.csv'), 'utf8'))
    expect(qs.length).toBe(21649)
    expect(new Set(qs.map((q) => q.round))).toEqual(new Set(['KD', 'VCNV', 'VD']))
    for (const q of qs) {
      const key = { answer: q.answer, accepted: q.acceptedAnswers, keywords: q.requiredKeywords }
      for (const form of q.acceptedAnswers.split('|').filter(Boolean)) expect(isCorrectAnswer(form, key), q.qid).toBe(true)
    }
  })
})
