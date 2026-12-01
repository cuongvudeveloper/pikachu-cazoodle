// Pikachu board generation and validation.

/** Boards (levels) generated per match. */
export const PIKACHU_LEVELS = 10
export const PIKACHU_COLS = 16
export const PIKACHU_ROWS = 9
/** Largest board dimension a client may report (matches the client's padded grid). */
export const PIKACHU_MAX_DIM = 20

type Rng = () => number

function createSeededRandom(seed: number): Rng {
  let s = (seed | 0) || 123456789
  return function () {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function generateMatrix(cols: number, rows: number, randomFn: Rng): number[][] {
  const a: number[][] = Array.from({ length: cols + 2 }, () => new Array(rows + 2).fill(0))
  const total = cols * rows
  const kinds = total / 4
  let remain = total

  for (let k = 1; k <= kinds; k++) {
    for (let t = 0; t < 4; t++) {
      let key = Math.floor(randomFn() * remain--) + 1
      let placed = false
      for (let i = 1; i <= cols && !placed; i++) {
        for (let j = 1; j <= rows; j++) {
          if (a[i][j] === 0 && --key === 0) {
            a[i][j] = k
            placed = true
            break
          }
        }
      }
    }
  }
  return a
}

/** One match worth of boards, fully determined by `seed`. */
export function generatePikachuMaps(seed: number): number[][][] {
  const rng = createSeededRandom(seed)
  return Array.from({ length: PIKACHU_LEVELS }, () => generateMatrix(PIKACHU_COLS, PIKACHU_ROWS, rng))
}

export function randomMapSeed(rng: Rng = Math.random): number {
  return Math.floor(rng() * 2147483647) + 1
}

function isMatrix(value: unknown): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= PIKACHU_MAX_DIM + 2 &&
    value.every(
      (row) =>
        Array.isArray(row) &&
        row.length <= PIKACHU_MAX_DIM + 2 &&
        row.every((cell) => Number.isInteger(cell))
    )
  )
}

/** Stored boards are either one matrix or a list of matrices (one per level). */
export function parseStoredBoards(raw: unknown): number[][][] | number[][] | null {
  if (isMatrix(raw)) return raw
  if (Array.isArray(raw) && raw.length > 0 && raw.length <= 1000 && raw.every(isMatrix)) {
    return raw as number[][][]
  }
  return null
}
