import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { buildHashSql, type StoredQuestion } from '../../scripts/olympia-hash'
import { buildSeedSql, hashText, normalizeText, parseCsv, parseQuestions, type OlympiaQuestion } from '../../scripts/olympia-seed'
import { isCorrectAnswer } from '../../src/shared/games/olympia/answer'

const HEADER = 'qid,season,match,round,subject,question,answer,accepted_answers,required_keywords'

const question = (qid: string, text: string, answer = 'a', round: OlympiaQuestion['round'] = 'KD'): OlympiaQuestion => ({
  qid, season: 1, matchCode: 'M', round, subject: 'S', question: text, answer, acceptedAnswers: 'A', requiredKeywords: '',
})

function questionBank(): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  for (const file of ['0006_olympia_questions', '0008_olympia_accepted_answers', '0013_olympia_question_hash']) {
    db.exec(readFileSync(resolve(import.meta.dirname, `../../migrations/${file}.sql`), 'utf8'))
  }
  return db
}

const qidsOf = (db: DatabaseSync): string[] => db.prepare('SELECT qid FROM olympia_questions ORDER BY id').all().map((r) => String(r.qid))

describe('olympia question de-duplication', () => {
  it('ignores case, spacing, Unicode form, double quotes, list commas and closing punctuation', () => {
    const base = normalizeText('Ai viết "Truyện Kiều", tác phẩm nổi tiếng?')
    expect(normalizeText('  ai   viết “Truyện Kiều” tác phẩm nổi tiếng '.normalize('NFD'))).toBe(base)
  })

  it('keeps differences that change the meaning', () => {
    const pairs = [
      ['Tính 5!', 'Tính 5'], ['Tính 5-3', 'Tính 5+3'], ['Số 1,5', 'Số 15'], ['x² = ?', 'x2 = ?'], ["Tính f'(x)", 'Tính f(x)'], ['ma', 'má'],
      ['-5', '5'], ['π', 'Ω'], ['?', '…'],
    ]
    for (const [a, b] of pairs) expect(hashText(a!), `${a} / ${b}`).not.toBe(hashText(b!))
  })

  it('stores the SHA-256 of the normalized question and answer', () => {
    const db = questionBank()
    db.exec(buildSeedSql([question('a', 'Một cộng một?', 'Hai.')]))
    const row = db.prepare('SELECT normalized_question_hashed AS q, normalized_answer_hashed AS a FROM olympia_questions').get()
    expect([row?.q, row?.a]).toEqual([hashText('một cộng một'), hashText('hai')])
    expect(row?.q).toMatch(/^[0-9a-f]{64}$/)
  })

  it('skips a new qid whose question and answer are already in the bank or earlier in the same file', () => {
    const db = questionBank()
    db.exec(buildSeedSql([question('a', 'Câu một?', 'Một'), question('b', 'câu  MỘT', ' một. '), question('c', 'Câu hai?', 'Hai')]))
    expect(qidsOf(db)).toEqual(['a', 'c'])
    db.exec(buildSeedSql([question('d', 'Câu hai', 'HAI'), question('e', 'Câu ba?', 'Ba')]))
    expect(qidsOf(db)).toEqual(['a', 'c', 'e'])
  })

  it('keeps a repeated question that has another answer, and a repeated answer to another question', () => {
    const db = questionBank()
    db.exec(buildSeedSql([question('a', 'Từ còn thiếu?', 'Tình yêu'), question('b', 'Từ còn thiếu?', 'Mùa xuân')]))
    db.exec(buildSeedSql([question('c', 'Từ còn thiếu?', 'Quê hương'), question('d', 'Từ nào?', 'Tình yêu')]))
    expect(qidsOf(db)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('keeps VCNV rows, which belong to their match obstacle', () => {
    const db = questionBank()
    db.exec(buildSeedSql([question('a', 'Từ còn thiếu?'), question('1-M-VCNV-1', 'Từ còn thiếu?', 'a', 'VCNV'), question('1-M-VCNV-2', 'Từ còn thiếu?', 'a', 'VCNV')]))
    expect(qidsOf(db)).toEqual(['a', '1-M-VCNV-1', '1-M-VCNV-2'])
  })

  it('updates rows already in the bank, repeated or not, and backfills their hashes', () => {
    const db = questionBank()
    const insert = db.prepare("INSERT INTO olympia_questions (qid, season, match_code, round, subject, question, answer) VALUES (?, 1, 'M', 'KD', 'S', 'Câu cũ?', 'x')")
    insert.run('a')
    insert.run('b')
    db.exec(buildSeedSql([question('a', 'Câu cũ?'), question('b', 'Câu cũ?')]))
    const rows = db.prepare('SELECT qid, answer, normalized_question_hashed AS q, normalized_answer_hashed AS a FROM olympia_questions ORDER BY id').all()
    const hashed = [hashText('Câu cũ'), hashText('a')]
    expect(rows.map((r) => [r.qid, r.answer, r.q, r.a])).toEqual([['a', 'a', ...hashed], ['b', 'a', ...hashed]])
  })
})

const storedRows = (db: DatabaseSync): StoredQuestion[] =>
  db.prepare('SELECT id, question, answer, normalized_question_hashed, normalized_answer_hashed FROM olympia_questions ORDER BY id').all() as unknown as StoredQuestion[]

function insertUnhashed(db: DatabaseSync, qid: string, text: string, answer: string): void {
  db.prepare("INSERT INTO olympia_questions (qid, season, match_code, round, subject, question, answer) VALUES (?, 1, 'M', 'KD', 'S', ?, ?)").run(qid, text, answer)
}

describe('olympia hash backfill', () => {
  it('hashes the stored rows, so that the seed then skips their duplicates', () => {
    const db = questionBank()
    insertUnhashed(db, 'old', "Câu 'cũ'?", 'Một')
    db.exec(buildHashSql(storedRows(db)).sql)
    const [row] = storedRows(db)
    expect([row?.normalized_question_hashed, row?.normalized_answer_hashed]).toEqual([hashText("câu 'cũ'"), hashText('một')])
    db.exec(buildSeedSql([question('new', "Câu 'cũ'", 'một')]))
    expect(qidsOf(db)).toEqual(['old'])
  })

  it('writes only missing or outdated hashes, and counts duplicates without removing them', () => {
    const db = questionBank()
    db.exec(buildSeedSql([question('a', 'Câu?', 'Một')]))
    insertUnhashed(db, 'b', 'câu', 'một')
    insertUnhashed(db, 'c', 'Câu khác?', 'Hai')
    db.prepare("UPDATE olympia_questions SET normalized_question_hashed = ?, normalized_answer_hashed = ? WHERE qid = 'c'").run('f'.repeat(64), 'f'.repeat(64))
    const first = buildHashSql(storedRows(db))
    expect([first.changed, first.duplicates]).toEqual([2, 1])
    db.exec(first.sql)
    expect(buildHashSql(storedRows(db))).toEqual({ sql: '', changed: 0, duplicates: 1 })
    expect(qidsOf(db)).toEqual(['a', 'b', 'c'])
  })

  it('keeps each statement under the D1 size limit', () => {
    const rows = Array.from({ length: 2000 }, (_, i) => ({ id: i + 1, question: `q${i}`, answer: 'a', normalized_question_hashed: '', normalized_answer_hashed: '' }))
    const statements = buildHashSql(rows).sql.split(';\n').filter(Boolean)
    expect(statements.length).toBeGreaterThan(1)
    for (const s of statements) expect(Buffer.byteLength(s)).toBeLessThan(100_000)
  })
})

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
