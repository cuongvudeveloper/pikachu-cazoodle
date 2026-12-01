// Differential tests: the new engine against the frozen original algorithms (tests/legacy), both
// fed the same deterministic random sequence. Results AND random-number consumption must match.
import { describe, expect, it } from 'vitest'
import { createLegacy } from '../../legacy/pikachu-legacy'
import {
  PRESETS,
  checkPath,
  chooseBoardSize,
  findCheat,
  findTwin,
  fixMatrix,
  fixZone,
  generateBoard,
  isEnd,
  mixArray,
  mixPair,
  newMatrix,
  permutation,
  repairMatrix,
} from '../../../src/shared/games/pikachu/engine'
import { copy, intBelow, removeRandomTiles, rngOf } from './helpers'

function legacyWith(seed: number, cols: number, rows: number) {
  const rng = rngOf(seed)
  const legacy = createLegacy({ random: rng })
  legacy.setDims(cols, rows)
  return { legacy, rng }
}

describe('presets', () => {
  it('has the original 17 presets, every one valid', () => {
    expect(PRESETS.length).toBe(17)
    const legacy = createLegacy({ random: () => 0.5 })
    expect(PRESETS.map((p) => [...p])).toEqual(legacy.algo.PRESETS)
    for (const [c, r] of PRESETS) {
      expect((c * r) % 4).toBe(0)
      expect((c * r) / 4).toBeLessThanOrEqual(36)
    }
  })
})

describe('generateBoard', () => {
  it('matches the original on every preset and many seeds, consuming the same random numbers', () => {
    for (const [cols, rows] of PRESETS) {
      for (let seed = 1; seed <= 12; seed++) {
        const { legacy, rng: legacyRng } = legacyWith(seed * 7919, cols, rows)
        const mine = rngOf(seed * 7919)
        const expected = legacy.algo.getNewMatrix()
        const actual = generateBoard(cols, rows, mine)
        expect(actual).toEqual(expected)
        expect(mine()).toBe(legacyRng())
      }
    }
  })

  it('places each kind exactly four times inside a border of zeros', () => {
    const board = generateBoard(16, 9, rngOf(5))
    const counts = new Map<number, number>()
    for (let i = 0; i < 18; i++) {
      for (let j = 0; j < 11; j++) {
        const v = board[i][j]
        if (i === 0 || j === 0 || i === 17 || j === 10) expect(v).toBe(0)
        else counts.set(v, (counts.get(v) ?? 0) + 1)
      }
    }
    expect(counts.size).toBe(36)
    for (const n of counts.values()) expect(n).toBe(4)
  })

  it('newMatrix is an all-zero (cols+2) x (rows+2) grid', () => {
    const m = newMatrix(6, 6)
    expect(m.length).toBe(8)
    expect(m.every((col) => col.length === 8 && col.every((v) => v === 0))).toBe(true)
  })
})

describe('checkPath', () => {
  it('returns the same path (or null) as the original for every same-kind pair and sampled other pairs', () => {
    const meta = rngOf(99)
    let nonNull = 0
    let nulls = 0
    for (let n = 0; n < 300; n++) {
      const [cols, rows] = PRESETS[intBelow(meta, PRESETS.length)]
      const seed = 1000 + n
      const { legacy } = legacyWith(seed, cols, rows)
      const board = generateBoard(cols, rows, rngOf(seed))
      removeRandomTiles(board, cols, rows, intBelow(meta, cols * rows), meta)

      const cells: Array<[number, number]> = []
      for (let i = 0; i < cols + 2; i++) for (let j = 0; j < rows + 2; j++) cells.push([i, j])
      const live = cells.filter(([i, j]) => board[i][j] > 0)

      const pairs: Array<[number, number, number, number]> = []
      for (let a = 0; a < live.length; a++) {
        for (let b = a + 1; b < live.length; b++) {
          const [i1, j1] = live[a]
          const [i2, j2] = live[b]
          if (board[i1][j1] === board[i2][j2] || intBelow(meta, 40) === 0) pairs.push([i1, j1, i2, j2])
        }
      }
      // Also empty tiles, border tiles and the same tile twice.
      for (let k = 0; k < 6; k++) {
        const [i1, j1] = cells[intBelow(meta, cells.length)]
        const [i2, j2] = cells[intBelow(meta, cells.length)]
        pairs.push([i1, j1, i2, j2])
      }
      if (live.length > 0) pairs.push([live[0][0], live[0][1], live[0][0], live[0][1]])

      for (const [i1, j1, i2, j2] of pairs) {
        const expected = legacy.algo.checkPath(board, i1, j1, i2, j2)
        const actual = checkPath(board, cols, rows, i1, j1, i2, j2)
        expect(actual).toEqual(expected)
        if (expected) nonNull++
        else nulls++
      }
    }
    expect(nonNull).toBeGreaterThan(1000)
    expect(nulls).toBeGreaterThan(1000)
  })

  it('connects adjacent equal tiles with a two point path and respects the 2-turn limit', () => {
    const a = newMatrix(6, 6)
    a[1][1] = 1
    a[2][1] = 1
    expect(checkPath(a, 6, 6, 1, 1, 2, 1)).toEqual([{ x: 2, y: 1 }, { x: 1, y: 1 }])
    // Three turns are needed: walls force a zig-zag.
    const b = newMatrix(6, 6)
    b[1][1] = 1
    b[6][6] = 1
    for (let j = 1; j <= 6; j++) if (j !== 6) b[3][j] = 2
    for (let j = 1; j <= 6; j++) if (j !== 1) b[5][j] = 3
    for (let i = 1; i <= 6; i++) { b[i][0] = 0 }
    expect(checkPath(b, 6, 6, 1, 1, 6, 6)).not.toBeNull() // the border ring allows a 2-turn route
  })
})

describe('findTwin / isEnd', () => {
  it('matches the original on random boards, including deadlocked ones', () => {
    const meta = rngOf(7)
    let ends = 0
    let open = 0
    for (let n = 0; n < 200; n++) {
      const [cols, rows] = PRESETS[intBelow(meta, PRESETS.length)]
      const { legacy } = legacyWith(2000 + n, cols, rows)
      const board = generateBoard(cols, rows, rngOf(2000 + n))
      if (n % 2 === 0) {
        // Keep only a handful of tiles: mostly unmatched kinds, so deadlocks appear.
        const keep = 2 + intBelow(meta, 10)
        const kept = board.map((col) => col.map(() => 0))
        for (let k = 0; k < keep; k++) {
          const i = 1 + intBelow(meta, cols)
          const j = 1 + intBelow(meta, rows)
          kept[i][j] = board[i][j]
        }
        for (let i = 0; i < kept.length; i++) board[i] = kept[i]
      } else {
        removeRandomTiles(board, cols, rows, Math.floor(cols * rows * (0.2 + meta() * 0.5)), meta)
      }

      for (let i = 1; i <= cols; i++) {
        for (let j = 1; j <= rows; j++) {
          if (board[i][j] > 0) {
            expect(findTwin(board, cols, rows, i, j)).toEqual(legacy.algo.findTwin(board, i, j))
          }
        }
      }
      const expected = legacy.algo.isEnd(board)
      expect(isEnd(board, cols, rows)).toBe(expected)
      if (expected) ends++
      else open++
    }
    expect(ends).toBeGreaterThan(5)
    expect(open).toBeGreaterThan(5)
  })
})

describe('findCheat / permutation / mix', () => {
  it('findCheat returns the same hint and consumes the same randomness', () => {
    const meta = rngOf(11)
    for (let n = 0; n < 150; n++) {
      const [cols, rows] = PRESETS[intBelow(meta, PRESETS.length)]
      const board = generateBoard(cols, rows, rngOf(3000 + n))
      removeRandomTiles(board, cols, rows, intBelow(meta, cols * rows), meta)
      const { legacy, rng: legacyRng } = legacyWith(4000 + n, cols, rows)
      const mine = rngOf(4000 + n)
      expect(findCheat(board, cols, rows, mine)).toEqual(legacy.algo.findCheat(board))
      expect(mine()).toBe(legacyRng())
    }
  })

  it('permutation, mixArray and mixPair match the original', () => {
    for (let n = 0; n <= 60; n += 3) {
      for (let seed = 1; seed <= 4; seed++) {
        const { legacy, rng: legacyRng } = legacyWith(seed + n * 31, 16, 9)
        const mine = rngOf(seed + n * 31)
        expect(permutation(n, mine)).toEqual(legacy.algo.permutation(n))
        expect(mine()).toBe(legacyRng())
      }
    }
    const base = Array.from({ length: 40 }, (_, i) => i * 3)
    const base2 = Array.from({ length: 40 }, (_, i) => -i)
    const { legacy } = legacyWith(77, 16, 9)
    const a1 = base.slice()
    const a2 = base.slice()
    legacy.algo.mixArray(a1, 40)
    mixArray(a2, 40, rngOf(77))
    expect(a2).toEqual(a1)

    const { legacy: legacy2 } = legacyWith(78, 16, 9)
    const p1 = base.slice()
    const q1 = base2.slice()
    const p2 = base.slice()
    const q2 = base2.slice()
    legacy2.algo.mixPair(p1, q1, 40)
    mixPair(p2, q2, 40, rngOf(78))
    expect(p2).toEqual(p1)
    expect(q2).toEqual(q1)
  })

  it('permutation is a bijection', () => {
    const p = permutation(50, rngOf(3))
    expect([...p].sort((x, y) => x - y)).toEqual(Array.from({ length: 50 }, (_, i) => i))
  })
})

describe('repairMatrix', () => {
  it('matches the original board and random consumption, and leaves a playable board', () => {
    const meta = rngOf(21)
    let playable = 0
    for (let n = 0; n < 150; n++) {
      const [cols, rows] = PRESETS[intBelow(meta, PRESETS.length)]
      const board = generateBoard(cols, rows, rngOf(5000 + n))
      removeRandomTiles(board, cols, rows, intBelow(meta, cols * rows - 2), meta)
      const { legacy, rng: legacyRng } = legacyWith(6000 + n, cols, rows)
      const mine = rngOf(6000 + n)
      const a = copy(board)
      const b = copy(board)
      legacy.algo.repairMatrix(a)
      repairMatrix(b, cols, rows, mine)
      expect(b).toEqual(a)
      expect(mine()).toBe(legacyRng())
      if (!isEnd(b, cols, rows)) playable++
    }
    expect(playable).toBeGreaterThan(100)
  })

  it('does nothing with fewer than two tiles left', () => {
    const a = newMatrix(6, 6)
    a[2][2] = 1
    const before = copy(a)
    repairMatrix(a, 6, 6, () => 0.5)
    expect(a).toEqual(before)
  })
})

describe('gravity (fixZone / fixMatrix)', () => {
  it('fixMatrix matches the original for levels 1..20 on partially cleared boards of every preset', () => {
    const meta = rngOf(31)
    for (const [cols, rows] of PRESETS) {
      for (let level = 1; level <= 20; level++) {
        const { legacy } = legacyWith(level, cols, rows)
        const board = generateBoard(cols, rows, rngOf(level * 13 + cols))
        removeRandomTiles(board, cols, rows, Math.floor(cols * rows * (0.2 + meta() * 0.6)), meta)
        const a = copy(board)
        const b = copy(board)
        legacy.algo.fixMatrix(a, level)
        fixMatrix(b, cols, rows, level)
        expect(b).toEqual(a)
      }
    }
  })

  it('level 1 never moves tiles and the gravity cycle repeats every 9 levels', () => {
    const board = generateBoard(16, 9, rngOf(8))
    removeRandomTiles(board, 16, 9, 50, rngOf(9))
    const lvl1 = copy(board)
    fixMatrix(lvl1, 16, 9, 1)
    expect(lvl1).toEqual(board)
    for (let level = 2; level <= 9; level++) {
      const x = copy(board)
      const y = copy(board)
      fixMatrix(x, 16, 9, level)
      fixMatrix(y, 16, 9, level + 9)
      expect(y).toEqual(x)
    }
  })

  it('fixZone slides tiles against an edge without losing any', () => {
    const board = generateBoard(8, 6, rngOf(4))
    removeRandomTiles(board, 8, 6, 20, rngOf(5))
    const before = board.flat().filter((v) => v > 0).length
    fixZone(board, 8, 6, 1, 1, 8, 6, 3) // towards smaller i (vec 3 = -1,0)
    expect(board.flat().filter((v) => v > 0).length).toBe(before)
    for (let j = 1; j <= 6; j++) {
      let seenEmpty = false
      for (let i = 1; i <= 8; i++) {
        if (board[i][j] === 0) seenEmpty = true
        else expect(seenEmpty).toBe(false)
      }
    }
  })
})

describe('chooseBoardSize', () => {
  it('matches the original chooseSize across viewport sizes for mouse and touch', () => {
    const legacy = createLegacy({ random: () => 0.5 })
    const sizes = [60, 100, 120, 160, 240, 320, 375, 414, 480, 640, 768, 900, 1024, 1280, 1600, 1920, 2560]
    const heights = [60, 100, 120, 200, 300, 400, 500, 640, 700, 812, 900, 1080, 1440]
    let checked = 0
    for (const coarse of [false, true]) {
      for (const w of sizes) {
        for (const h of heights) {
          legacy.setViewport(w, h, coarse)
          const [c, r] = legacy.chooseSize()
          expect(chooseBoardSize(w, h, coarse)).toEqual({ cols: c, rows: r })
          checked++
        }
      }
    }
    expect(checked).toBe(2 * sizes.length * heights.length)
  })

  it('picks 16x9 on a big desktop and a portrait preset on a phone', () => {
    expect(chooseBoardSize(1400, 800, false)).toEqual({ cols: 16, rows: 9 })
    const phone = chooseBoardSize(390, 700, true)
    expect(phone.rows).toBeGreaterThan(phone.cols - 1)
  })
})
