import { describe, expect, it } from 'vitest'
import { isCorrectAnswer, letterCount, normalizeAnswer, parseKeywords } from '../../../src/shared/games/olympia/answer'

// Keys below are taken verbatim from data/olympia/questions_reviewed.csv.
describe('answer grading', () => {
  it('keeps only A-Z and 0-9 of the guess', () => {
    expect(normalizeAnswer('Nguyễn Đình Thi!')).toBe('NGUYENDINHTHI')
    expect(normalizeAnswer('Thật - Giả, Kiểm chứng')).toBe('THATGIAKIEMCHUNG')
    expect(normalizeAnswer('1/4 π @')).toBe('14')
  })

  it('accepts a guess equal to one accepted form', () => {
    const key = { answer: 'Thật - Giả, Kiểm chứng', accepted: 'THATGIAKIEMCHUNG|KIEMCHUNGTHATGIA|TGKC' }
    expect(isCorrectAnswer('thật giả kiểm chứng', key)).toBe(true)
    expect(isCorrectAnswer('Kiểm chứng - Thật giả', key)).toBe(true)
    expect(isCorrectAnswer('tgkc', key)).toBe(true)
    expect(isCorrectAnswer('thật giả', key)).toBe(false)
    expect(isCorrectAnswer('chương trình thật giả kiểm chứng', key)).toBe(false)
  })

  it('compares exactly, with no typo tolerance', () => {
    const key = { answer: '1008', accepted: '1008|MOTNGHINKHONGTRAMTAM' }
    expect(isCorrectAnswer('1008', key)).toBe(true)
    expect(isCorrectAnswer('một nghìn không trăm tám', key)).toBe(true)
    expect(isCorrectAnswer('1009', key)).toBe(false)
    expect(isCorrectAnswer('Nguyen Dinh Th', { answer: 'Nguyễn Đình Thi', accepted: 'NGUYENDINHTHI' })).toBe(false)
  })

  it('also accepts a guess containing one keyword of every group', () => {
    const key = { answer: 'Hội đồng Tương trợ Kinh tế / SEV', accepted: 'HOIDONGTUONGTROKINHTE|HDTTKT|SEV', keywords: 'DONG;TUONG;KINH' }
    expect(isCorrectAnswer('SEV', key)).toBe(true)
    expect(isCorrectAnswer('Hội đồng tương trợ kinh tế các nước XHCN', key)).toBe(true)
    expect(isCorrectAnswer('Hội đồng kinh tế', key)).toBe(false)
    const alts = { answer: '…', accepted: 'DAYCOLAI', keywords: 'COLAI|GIANNO|DANNO|COGIAN|NONG|LANH;DUT|NHIET|CO' }
    expect(parseKeywords(alts.keywords)).toHaveLength(2)
    expect(isCorrectAnswer('dây giãn nở vì nhiệt', alts)).toBe(true)
    expect(isCorrectAnswer('trời lạnh', alts)).toBe(false)
  })

  it('falls back to the normalized answer when there are no accepted forms', () => {
    expect(isCorrectAnswer('kỹ năng', { answer: 'KỸNĂNG' })).toBe(true)
    expect(isCorrectAnswer('trade', { answer: 'Trade', accepted: '' })).toBe(true)
    expect(isCorrectAnswer('', { answer: 'Trade' })).toBe(false)
    expect(isCorrectAnswer('?!', { answer: 'Trade' })).toBe(false)
  })

  it('counts VCNV tiles without spaces', () => {
    expect(letterCount('KỸNĂNG')).toBe(6)
    expect(letterCount('QUỐC HỘI')).toBe(7)
    expect(letterCount('KỸNĂNG'.normalize('NFD'))).toBe(6)
    expect(letterCount('1/4')).toBe(3)
  })
})
