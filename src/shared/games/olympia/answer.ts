// Automatic grading of typed answers against the reviewed question bank
// (data/olympia/questions_reviewed.csv).
//
// Each question carries:
//  - accepted_answers: "|"-separated forms, already written in A-Z and 0-9 only
//    ("THATGIAKIEMCHUNG|KIEMCHUNGTHATGIA|TGKC").
//  - required_keywords (optional): ";"-separated groups, each a "|"-separated list of alternatives
//    ("COLAI|GIANNO;DUT|NHIET": one of COLAI/GIANNO and one of DUT/NHIET).
// The guess is reduced to A-Z and 0-9 (accents removed, đ -> D, everything else dropped). It is
// correct when it equals one accepted form, or when it contains a keyword of every group.

/** Uppercase A-Z and 0-9 only: "Nguyễn Đình Thi!" -> "NGUYENDINHTHI". */
export function normalizeAnswer(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

/** "A|B" -> ["A", "B"], normalized, empty forms dropped. */
export function parseAccepted(raw: string): string[] {
  return raw.split('|').map(normalizeAnswer).filter(Boolean)
}

/** "A|B;C" -> [["A", "B"], ["C"]], normalized, empty groups dropped. */
export function parseKeywords(raw: string): string[][] {
  return raw
    .split(';')
    .map((g) => g.split('|').map(normalizeAnswer).filter(Boolean))
    .filter((g) => g.length > 0)
}

export interface AnswerKey {
  /** The display answer; its normalized form is accepted when `accepted` is empty. */
  answer: string
  /** Raw accepted_answers column. */
  accepted?: string
  /** Raw required_keywords column. */
  keywords?: string
}

/** Whether `guess` counts as the bank's answer. */
export function isCorrectAnswer(guess: string, key: AnswerKey): boolean {
  const g = normalizeAnswer(guess)
  if (!g) return false
  const accepted = parseAccepted(key.accepted ?? '')
  if (accepted.length === 0) accepted.push(normalizeAnswer(key.answer))
  if (accepted.includes(g)) return true
  const groups = parseKeywords(key.keywords ?? '')
  return groups.length > 0 && groups.every((alts) => alts.some((k) => g.includes(k)))
}

/** Tiles of a VCNV row: the answer's characters without spaces. */
export function letterCount(answer: string): number {
  return [...answer.normalize('NFC').replace(/\s+/g, '')].length
}
