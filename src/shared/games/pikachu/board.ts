// Seeded Pikachu boards: a room's boards are fully determined by one seed so the server can
// store them (or just the seed) and every client plays the same levels.
import { generateBoard } from './engine'
import type { Rng } from './engine'

/** Boards (levels) generated per match; solo ends after this many levels. */
export const PIKACHU_LEVELS = 10
export const ROOM_COLS = 16
export const ROOM_ROWS = 9
/** Largest board dimension a client may report. */
export const PIKACHU_MAX_DIM = 20

/** mulberry32: small deterministic PRNG in [0, 1). Same constants as the original code. */
export function createSeededRandom(seed: number): Rng {
  let s = (seed | 0) || 123456789
  return function () {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** One match worth of boards (10 levels of 16x9) from ONE sequential seeded rng. */
export function generateMatchBoards(seed: number): number[][][] {
  const rng = createSeededRandom(seed)
  return Array.from({ length: PIKACHU_LEVELS }, () => generateBoard(ROOM_COLS, ROOM_ROWS, rng))
}

/** A single board from its own seed (legacy client getSeededMatrix). */
export function seededBoard(seed: number, cols: number, rows: number): number[][] {
  return generateBoard(cols, rows, createSeededRandom(seed))
}

/** A fresh map seed in 1..2147483647. */
export function randomMapSeed(rng: Rng = Math.random): number {
  return Math.floor(rng() * 2147483647) + 1
}

function isMatrix(value: unknown): value is number[][] {
  if (!Array.isArray(value) || value.length === 0 || value.length > PIKACHU_MAX_DIM + 2) return false
  const width = Array.isArray(value[0]) ? value[0].length : -1
  return value.every(
    (row) =>
      Array.isArray(row) &&
      row.length === width &&
      row.length <= PIKACHU_MAX_DIM + 2 &&
      row.every((cell) => Number.isInteger(cell))
  )
}

/** Stored match boards: a non-empty list (at most 1000) of rectangular integer matrices. */
export function isValidBoards(raw: unknown): raw is number[][][] {
  return Array.isArray(raw) && raw.length > 0 && raw.length <= 1000 && raw.every(isMatrix)
}
