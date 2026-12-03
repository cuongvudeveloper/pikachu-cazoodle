import { describe, expect, it } from 'vitest'
import { compact, isCorrectAnswer, letterCount, parseAnswer } from '../../../src/shared/games/olympia/answer'

// Answers below are taken verbatim from data/olympia/questions.csv.
describe('answer grading', () => {
  it('ignores accents, case, spaces and punctuation', () => {
    expect(compact('Nguyễn Đình Thi!')).toBe('nguyendinhthi')
    expect(isCorrectAnswer('nguyen dinh thi', 'Nguyễn Đình Thi')).toBe(true)
    expect(isCorrectAnswer('kỹ năng', 'KỸNĂNG')).toBe(true)
    expect(isCorrectAnswer('Bác Hồ', 'BÁCHỒ')).toBe(true)
    expect(isCorrectAnswer('trade', 'Trade')).toBe(true)
  })

  it('accepts any " / " alternative but keeps "/" inside numbers and units', () => {
    const a = 'Tế bào chất / Ngoài nhân / Ti thể'
    expect(isCorrectAnswer('ti the', a)).toBe(true)
    expect(isCorrectAnswer('DNA ngoài nhân', a)).toBe(true)
    expect(isCorrectAnswer('nhân tế bào', a)).toBe(false)
    expect(isCorrectAnswer('1/4', '1/4')).toBe(true)
    expect(isCorrectAnswer('1', '1/4')).toBe(false)
    expect(isCorrectAnswer('4', '1/4')).toBe(false)
    expect(isCorrectAnswer('20/11', 'Ngày Nhà giáo Việt Nam / 20/11')).toBe(true)
  })

  it('compares numbers exactly, with or without a unit', () => {
    expect(isCorrectAnswer('1008', '1008')).toBe(true)
    expect(isCorrectAnswer('1009', '1008')).toBe(false)
    expect(isCorrectAnswer('4 mét', '4')).toBe(true)
    expect(isCorrectAnswer('40', '4')).toBe(false)
    expect(isCorrectAnswer('85', '85 km/h (Gọi X và Y lần lượt là vận tốc xe khách và xe tải.)')).toBe(true)
    expect(isCorrectAnswer('1500 m', '1 500 m')).toBe(true)
    expect(isCorrectAnswer('4222,2', '4222,2 (6000 pound = 2724 kg)')).toBe(true)
  })

  it('needs every part of a multi-part answer, in any order', () => {
    expect(parseAnswer('Tim, phổi').parts).toEqual([['Tim'], ['phổi']])
    expect(parseAnswer('4222,2').parts).toEqual([['4222,2']])
    expect(isCorrectAnswer('phổi và tim', 'Tim, phổi')).toBe(true)
    expect(isCorrectAnswer('tim', 'Tim, phổi')).toBe(false)
    expect(isCorrectAnswer('10 và 8', '8, 10')).toBe(true)
    expect(isCorrectAnswer('8', '8, 10')).toBe(false)
    expect(isCorrectAnswer('Lý Nhân Tông, Lê Văn Thịnh', 'Lý Nhân Tông; Lê Văn Thịnh')).toBe(true)
    const gases = 'Carbon monoxide / CO, nitrogen dioxide / NO 2 , sulfur dioxide / SO 2'
    expect(isCorrectAnswer('CO, NO2, SO2', gases)).toBe(true)
    expect(isCorrectAnswer('CO, NO2', gases)).toBe(false)
  })

  it('tolerates a few extra words and small typos, not a different answer', () => {
    expect(isCorrectAnswer('nhà văn Nguyễn Tuân', 'Nguyễn Tuân')).toBe(true)
    expect(isCorrectAnswer('Huynh Thuc Kang', 'Huỳnh Thúc Kháng')).toBe(true)
    expect(isCorrectAnswer('Phan Bội Châu', 'Huỳnh Thúc Kháng')).toBe(false)
    expect(isCorrectAnswer('Nguyễn Tuân Nguyễn Du Hồ Xuân Hương Tố Hữu', 'Nguyễn Tuân')).toBe(false)
    expect(isCorrectAnswer('', 'Nguyễn Tuân')).toBe(false)
    expect(isCorrectAnswer('?!', 'Nguyễn Tuân')).toBe(false)
  })

  it('accepts a phrase containing "hoặc" as written, and short notes in parentheses', () => {
    expect(isCorrectAnswer('nhỏ hơn hoặc bằng', 'nhỏ hơn hoặc bằng')).toBe(true)
    expect(isCorrectAnswer('Sài Gòn', 'Thành phố Hồ Chí Minh (Sài Gòn)')).toBe(true)
  })

  it('counts VCNV tiles without spaces', () => {
    expect(letterCount('KỸNĂNG')).toBe(6)
    expect(letterCount('QUỐC HỘI')).toBe(7)
    expect(letterCount('KỸNĂNG'.normalize('NFD'))).toBe(6)
    expect(letterCount('1/4')).toBe(3)
  })
})

describe('answer grading, false positives found over the bank', () => {
  it('matches contained answers as whole words only', () => {
    expect(isCorrectAnswer('Biển Đông', 'Biên độ')).toBe(false)
    expect(isCorrectAnswer('Lương Thế Vinh', 'O, Ô, Ơ')).toBe(false)
    expect(isCorrectAnswer('o ô ơ', 'O, Ô, Ơ')).toBe(true)
    expect(isCorrectAnswer('Quốc hội Việt Nam', 'QUỐCHỘI')).toBe(true)
  })

  it('keeps letters such as π and symbol-only answers', () => {
    expect(isCorrectAnswer('π', 'π')).toBe(true)
    expect(isCorrectAnswer('p', 'π')).toBe(false)
    expect(isCorrectAnswer('@', '@')).toBe(true)
  })
})
