import { describe, expect, it } from 'vitest'
import { createLegacy } from '../../legacy/pikachu-legacy'
import { generatePikachuMaps, parseStoredBoards, randomMapSeed as legacyRandomSeed } from '../../legacy/pikachu-maps-legacy'
import {
  PIKACHU_LEVELS,
  PIKACHU_MAX_DIM,
  ROOM_COLS,
  ROOM_ROWS,
  createSeededRandom,
  generateMatchBoards,
  isValidBoards,
  randomMapSeed,
  seededBoard,
} from '../../../src/shared/games/pikachu/board'
import { PRESETS } from '../../../src/shared/games/pikachu/engine'
import { rngOf } from './helpers'

describe('createSeededRandom', () => {
  it('matches the original generator and is deterministic', () => {
    const legacy = createLegacy({ random: () => 0.5 })
    for (const seed of [1, 2, 42, 123456789, 2147483647, -5, 0, 3.7]) {
      const a = createSeededRandom(seed)
      const b = legacy.algo.createSeededRandom(seed)
      for (let n = 0; n < 50; n++) {
        const v = a()
        expect(v).toBe(b())
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThan(1)
      }
    }
    expect(createSeededRandom(0)()).toBe(createSeededRandom(123456789)()) // 0 falls back like the original
  })
})

describe('seeded boards', () => {
  it('seededBoard equals the legacy client getSeededMatrix for every preset', () => {
    for (const [cols, rows] of PRESETS) {
      for (const seed of [1, 7, 99, 31337, 2147483000]) {
        const legacy = createLegacy({ random: () => 0.5 })
        legacy.setDims(cols, rows)
        expect(seededBoard(seed, cols, rows)).toEqual(legacy.algo.getSeededMatrix(seed))
      }
    }
  })

  it('generateMatchBoards equals the legacy server generatePikachuMaps', () => {
    for (const seed of [1, 2, 3, 100, 54321, 987654321, 2147483647]) {
      const mine = generateMatchBoards(seed)
      expect(mine).toEqual(generatePikachuMaps(seed))
      expect(mine.length).toBe(PIKACHU_LEVELS)
      for (const board of mine) {
        expect(board.length).toBe(ROOM_COLS + 2)
        expect(board[0].length).toBe(ROOM_ROWS + 2)
      }
    }
  })

  it('boards of one match come from ONE sequential rng, so they differ from each other', () => {
    const boards = generateMatchBoards(77)
    expect(JSON.stringify(boards[0])).not.toBe(JSON.stringify(boards[1]))
    // and are not simply seed + n boards
    expect(boards[1]).not.toEqual(seededBoard(78, ROOM_COLS, ROOM_ROWS))
  })
})

describe('randomMapSeed', () => {
  it('matches the original and stays within 1..2147483647', () => {
    expect(randomMapSeed(() => 0)).toBe(1)
    expect(randomMapSeed(() => 0.999999999)).toBeLessThanOrEqual(2147483647)
    for (let s = 1; s < 20; s++) expect(randomMapSeed(rngOf(s))).toBe(legacyRandomSeed(rngOf(s)))
    expect(randomMapSeed()).toBeGreaterThanOrEqual(1)
  })
})

describe('isValidBoards', () => {
  const good = generateMatchBoards(5)
  it('accepts generated match boards', () => {
    expect(isValidBoards(good)).toBe(true)
    expect(parseStoredBoards(good)).not.toBeNull()
  })

  it('rejects non-lists, empty lists and bad matrices', () => {
    expect(isValidBoards(null)).toBe(false)
    expect(isValidBoards(undefined)).toBe(false)
    expect(isValidBoards('x')).toBe(false)
    expect(isValidBoards({})).toBe(false)
    expect(isValidBoards([])).toBe(false)
    expect(isValidBoards(good[0])).toBe(false) // a single matrix is not a match
    expect(isValidBoards([[]])).toBe(false)
    expect(isValidBoards([[[1.5]]])).toBe(false)
    expect(isValidBoards([[['a']]])).toBe(false)
    expect(isValidBoards([[[1, 2], [3]]])).toBe(false) // ragged
    expect(isValidBoards([good[0], 'nope'])).toBe(false)
  })

  it('rejects oversized matrices and lists', () => {
    const wide = Array.from({ length: PIKACHU_MAX_DIM + 3 }, () => [0])
    expect(isValidBoards([wide])).toBe(false)
    const tall = [Array.from({ length: PIKACHU_MAX_DIM + 3 }, () => 0)]
    expect(isValidBoards([tall])).toBe(false)
    const many = Array.from({ length: 1001 }, () => [[0]])
    expect(isValidBoards(many)).toBe(false)
    expect(isValidBoards(Array.from({ length: 1000 }, () => [[0]]))).toBe(true)
  })
})
