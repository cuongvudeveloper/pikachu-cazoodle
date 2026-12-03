// Automatic grading of typed answers against the free-text answers of the question bank.
//
// How the bank writes answers (surveyed over all 21,649 rows):
//  - " / " (with spaces) separates alternatives: "Tế bào chất / Ngoài nhân / Ti thể".
//    A "/" without spaces belongs to the answer: "1/4", "19/8/1945", "85 km/h".
//  - ", " and ";" separate the parts of a multi-part answer: "Tim, phổi", "Lý Nhân Tông; Lê Văn
//    Thịnh". A comma between digits is a decimal or thousands mark: "4222,2".
//  - "(...)" usually holds a worked solution; short ones are accepted as an alternative.
//  - VCNV answers have no spaces: "KỸNĂNG".
// Comparison ignores accents, case, spaces and punctuation. A single-part answer is accepted when
// the guess equals an alternative, gives the same number (units optional: "4 mét" for "4"), contains
// a 4+ character alternative as whole words plus a few extra words ("nhà văn Nguyễn Tuân"), or is
// within one typo per six characters. A multi-part answer needs every part as whole words somewhere
// in the guess, in any order.

const MAX_EXTRA_CHARS = 12
const MIN_CONTAINED = 4
const CHARS_PER_TYPO = 6
const SHORT_PAREN = 30
const PART_SEP = /\s*(?:;|,(?=\s)|(?<=\D),)\s*/
const ALT_SEP = /\s+\/\s+/

/** Lowercase words: accents removed, đ -> d, punctuation turned into spaces (letters such as π stay). */
export function normalizeWords(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Symbol-only answers ("@") are compared as typed, minus spaces and case. */
function bare(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/\s+/g, '')
}

/** normalizeWords without the spaces. */
export function compact(text: string): string {
  return normalizeWords(text).replace(/ /g, '')
}

/** "85 km/h" -> "85", "1 500 m" -> "1500", "4" -> "4"; null unless the text is a number with an optional short unit. */
function numericCore(text: string): string | null {
  const m = /^(\d+(?: \d+)*)(?: [a-z][a-z0-9]*(?: [a-z0-9]+){0,2})?$/.exec(normalizeWords(text))
  return m ? m[1]!.replace(/ /g, '') : null
}

export interface ParsedAnswer {
  /** Parts that must all be given; each lists its accepted alternatives (raw text). */
  parts: string[][]
  /** Whole-answer forms: the answer without its parentheses, and short parenthesised notes. */
  wholes: string[]
}

export function parseAnswer(answer: string): ParsedAnswer {
  const stripped = answer.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  const base = stripped || answer.trim()
  const notes = [...answer.matchAll(/\(([^)]*)\)/g)].map((m) => (m[1] ?? '').trim()).filter((s) => s && s.length <= SHORT_PAREN)
  const parts = base
    .split(PART_SEP)
    .map((p) => p.split(ALT_SEP).map((s) => s.trim()).filter((s) => bare(s) !== ''))
    .filter((alts) => alts.length > 0)
  return { parts, wholes: [base, ...notes] }
}

/** Whether `alt`'s words appear, whole and in order, in `guess`; or, for a VCNV-style answer
 * written without spaces, whether its letters do. */
function containsPhrase(guess: string, alt: string): boolean {
  const a = normalizeWords(alt)
  if (!a) return false
  const words = normalizeWords(guess)
  if (` ${words} `.includes(` ${a} `)) return true
  const c = compact(alt)
  if (words.split(' ').includes(c)) return true // "NO2" typed for "NO 2"
  return !/\s/.test(alt.trim()) && c.length >= CHARS_PER_TYPO && compact(guess).includes(c)
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]!
}

/** Whether the whole guess stands for one alternative. */
function matchesAlternative(guess: string, alt: string): boolean {
  const g = compact(guess)
  const a = compact(alt)
  if (!a) return bare(alt) !== '' && bare(guess) === bare(alt)
  if (g === a) return true
  const core = numericCore(alt)
  if (core !== null) return numericCore(guess) === core
  if (a.length >= MIN_CONTAINED && g.length <= a.length + MAX_EXTRA_CHARS && containsPhrase(guess, alt)) return true
  const typos = Math.floor(a.length / CHARS_PER_TYPO)
  return typos > 0 && Math.abs(g.length - a.length) <= typos && levenshtein(g, a) <= typos
}

/** Whether one part of a multi-part answer appears somewhere in the guess. */
function containsPart(guess: string, alt: string): boolean {
  const core = numericCore(alt)
  if (core !== null) return normalizeWords(guess).split(' ').includes(core)
  if (compact(alt) === '') return bare(alt) !== '' && bare(guess).includes(bare(alt))
  return containsPhrase(guess, alt)
}

/** Whether `guess` should count as the bank's `answer`. */
export function isCorrectAnswer(guess: string, answer: string): boolean {
  if (!bare(guess)) return false
  const { parts, wholes } = parseAnswer(answer)
  if (wholes.some((w) => matchesAlternative(guess, w))) return true
  if (parts.length === 1) return parts[0]!.some((alt) => matchesAlternative(guess, alt))
  const longest = parts.reduce((n, alts) => n + Math.max(...alts.map((a) => compact(a).length)), 0)
  if (compact(guess).length > longest + MAX_EXTRA_CHARS * 2) return false
  return parts.length > 1 && parts.every((alts) => alts.some((alt) => containsPart(guess, alt)))
}

/** Tiles of a VCNV row: the answer's characters without spaces. */
export function letterCount(answer: string): number {
  return [...answer.normalize('NFC').replace(/\s+/g, '')].length
}
