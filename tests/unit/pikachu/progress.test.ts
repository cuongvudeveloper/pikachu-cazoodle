import { describe, expect, it } from 'vitest'
import {
  MAX_SCORE,
  MIN_SCORE,
  MIN_SEC_PER_LEVEL,
  PROGRESS_GRACE_MS,
  PROGRESS_MIN_INTERVAL_MS,
  checkProgressPlausibility,
  parseStoredProgress,
  redactProgress,
  sanitizeProgress,
} from '../../../src/shared/games/pikachu/progress'
import type { PikachuProgress } from '../../../src/shared/games/pikachu/progress'
import { DEFAULT_PIKACHU_SETTINGS } from '../../../src/shared/games/pikachu/settings'

const base = {
  score: 100, level: 2, blood: 9, totalPieces: 144, remainPieces: 100, cols: 16, rows: 9,
}

describe('constants', () => {
  it('keep the original values', () => {
    expect(PROGRESS_MIN_INTERVAL_MS).toBe(800)
    expect(PROGRESS_GRACE_MS).toBe(3000)
    expect(MIN_SEC_PER_LEVEL).toBe(8)
    expect(MIN_SCORE).toBe(-100_000)
    expect(MAX_SCORE).toBe(10_000_000)
  })
})

describe('sanitizeProgress', () => {
  it('rebuilds a clean object with the given timestamp', () => {
    expect(sanitizeProgress({ ...base, junk: 'x', __proto__: { evil: 1 } }, 1234)).toEqual({ ...base, updatedAt: 1234 })
  })

  it('defaults updatedAt to now', () => {
    const before = Date.now()
    const p = sanitizeProgress(base)
    expect(p?.updatedAt).toBeGreaterThanOrEqual(before)
  })

  it('rejects non-objects and missing or non-numeric essentials', () => {
    for (const bad of [null, undefined, 'x', 5, true]) expect(sanitizeProgress(bad)).toBeNull()
    expect(sanitizeProgress({})).toBeNull()
    for (const key of ['score', 'level', 'blood', 'totalPieces', 'remainPieces', 'cols', 'rows'] as const) {
      expect(sanitizeProgress({ ...base, [key]: undefined })).toBeNull()
      expect(sanitizeProgress({ ...base, [key]: 'abc' })).toBeNull()
      expect(sanitizeProgress({ ...base, [key]: Number.NaN })).toBeNull()
      expect(sanitizeProgress({ ...base, [key]: Number.POSITIVE_INFINITY })).toBeNull()
    }
  })

  it('clamps and truncates numbers to their bounds', () => {
    const p = sanitizeProgress({ ...base, score: 99_999_999, level: 0, blood: -4, best: -999_999 }) as PikachuProgress
    expect(p.score).toBe(MAX_SCORE)
    expect(p.level).toBe(1)
    expect(p.blood).toBe(0)
    expect(p.best).toBe(MIN_SCORE)
    expect((sanitizeProgress({ ...base, level: 5000 }) as PikachuProgress).level).toBe(1000)
    expect((sanitizeProgress({ ...base, score: -500_000 }) as PikachuProgress).score).toBe(MIN_SCORE)
    expect((sanitizeProgress({ ...base, score: 12.9 }) as PikachuProgress).score).toBe(12)
    expect((sanitizeProgress({ ...base, score: '77' }) as PikachuProgress).score).toBe(77)
  })

  it('rejects inconsistent piece counts', () => {
    expect(sanitizeProgress({ ...base, remainPieces: 145, totalPieces: 144 })).toBeNull()
    expect(sanitizeProgress({ ...base, totalPieces: 200, remainPieces: 10 })).toBeNull() // > cols * rows
    expect(sanitizeProgress({ ...base, cols: 99, rows: 99, totalPieces: 400, remainPieces: 400 })).not.toBeNull() // dims clamp to 20x20
    expect(sanitizeProgress({ ...base, totalPieces: 144, remainPieces: 144 })).not.toBeNull()
  })

  it('keeps optional numbers only when present and finite', () => {
    const p = sanitizeProgress({ ...base, timeLimit: 576, timeLeft: 300.7, pathTs: 55, best: 1 }) as PikachuProgress
    expect(p.timeLimit).toBe(576)
    expect(p.timeLeft).toBe(300)
    expect(p.pathTs).toBe(55)
    expect(p.best).toBe(1)
    const q = sanitizeProgress({ ...base, timeLimit: 'x', timeLeft: undefined, pathTs: Number.NaN }) as PikachuProgress
    expect('timeLimit' in q).toBe(false)
    expect('timeLeft' in q).toBe(false)
    expect('pathTs' in q).toBe(false)
    expect((sanitizeProgress({ ...base, timeLeft: 9_999_999 }) as PikachuProgress).timeLeft).toBe(86_400)
  })

  it('bounds the board', () => {
    const ok = sanitizeProgress({ ...base, mat: [[0, 1, 2], [3, 4, 5]] }) as PikachuProgress
    expect(ok.mat).toEqual([[0, 1, 2], [3, 4, 5]])
    const messy = sanitizeProgress({ ...base, mat: [[-5, 99999, 'x', null, 7.9]] }) as PikachuProgress
    expect(messy.mat).toEqual([[-1, 10000, 0, 0, 7]])
    // Too many columns: the board is dropped (not an error); an over-long or non-array row rejects.
    const tooMany = sanitizeProgress({ ...base, mat: Array.from({ length: 21 }, () => [0]) }) as PikachuProgress
    expect('mat' in tooMany).toBe(false)
    expect(sanitizeProgress({ ...base, mat: [new Array(21).fill(0)] })).toBeNull()
    expect(sanitizeProgress({ ...base, mat: [5] })).toBeNull()
    expect(sanitizeProgress({ ...base, mat: 'nope' })).not.toBeNull()
    expect('mat' in (sanitizeProgress({ ...base, mat: 'nope' }) as PikachuProgress)).toBe(false)
  })

  it('validates the selection', () => {
    expect((sanitizeProgress({ ...base, firstSel: { i: 3, j: 4 } }) as PikachuProgress).firstSel).toEqual({ i: 3, j: 4 })
    expect((sanitizeProgress({ ...base, firstSel: null }) as PikachuProgress).firstSel).toBeNull()
    expect((sanitizeProgress({ ...base, firstSel: { i: 99, j: -3 } }) as PikachuProgress).firstSel).toEqual({ i: 20, j: 0 })
    expect('firstSel' in (sanitizeProgress({ ...base, firstSel: { i: 'a', j: 1 } }) as PikachuProgress)).toBe(false)
    expect('firstSel' in (sanitizeProgress({ ...base }) as PikachuProgress)).toBe(false)
  })

  it('validates the last path', () => {
    const path = [{ x: 1, y: 2 }, { x: 3, y: 4 }]
    expect((sanitizeProgress({ ...base, lastPath: path }) as PikachuProgress).lastPath).toEqual(path)
    expect((sanitizeProgress({ ...base, lastPath: null }) as PikachuProgress).lastPath).toBeNull()
    expect((sanitizeProgress({ ...base, lastPath: [{ x: 5000, y: -5000 }] }) as PikachuProgress).lastPath).toEqual([{ x: 1000, y: -1000 }])
    expect(sanitizeProgress({ ...base, lastPath: [{ x: 1, y: 'a' }] })).toBeNull()
    expect(sanitizeProgress({ ...base, lastPath: [null] })).toBeNull()
    expect('lastPath' in (sanitizeProgress({ ...base, lastPath: new Array(31).fill({ x: 1, y: 1 }) }) as PikachuProgress)).toBe(false)
    expect((sanitizeProgress({ ...base, lastPath: new Array(30).fill({ x: 1, y: 1 }) }) as PikachuProgress).lastPath).toHaveLength(30)
  })
})

describe('parseStoredProgress', () => {
  it('keeps the stored timestamp and re-validates everything else', () => {
    expect(parseStoredProgress({ ...base, updatedAt: 777 })?.updatedAt).toBe(777)
    expect(parseStoredProgress({ ...base, updatedAt: 777, score: 1e12 })?.score).toBe(MAX_SCORE)
  })

  it('replaces an unusable timestamp with now and rejects garbage rows', () => {
    const before = Date.now()
    for (const stamp of ['2024-01-01T00:00:00.000Z', Number.NaN, null, undefined, {}]) {
      expect(parseStoredProgress({ ...base, updatedAt: stamp })?.updatedAt).toBeGreaterThanOrEqual(before)
    }
    expect(parseStoredProgress(null)).toBeNull()
    expect(parseStoredProgress({ score: 1 })).toBeNull()
  })
})

describe('redactProgress', () => {
  it('drops the live board, path and selection only', () => {
    const full = sanitizeProgress({
      ...base, best: 5, timeLimit: 9, timeLeft: 3, pathTs: 4,
      mat: [[1]], firstSel: { i: 1, j: 1 }, lastPath: [{ x: 1, y: 1 }],
    }, 10) as PikachuProgress
    const r = redactProgress(full)
    expect('mat' in r).toBe(false)
    expect('firstSel' in r).toBe(false)
    expect('lastPath' in r).toBe(false)
    expect(r).toEqual({ ...base, best: 5, timeLimit: 9, timeLeft: 3, pathTs: 4, updatedAt: 10 })
    expect(full.mat).toBeDefined() // input untouched
  })
})

describe('checkProgressPlausibility', () => {
  const ok = (
    prev: { level: number; remainPieces: number } | null,
    next: { level: number; score: number; remainPieces: number },
    ms: number,
    settings = DEFAULT_PIKACHU_SETTINGS
  ) => checkProgressPlausibility(prev, next, ms, settings)

  it('accepts the very first write of a fresh match', () => {
    expect(ok(null, { level: 1, score: 0, remainPieces: 144 }, 0)).toBe(true)
  })

  it('level 1 score ceiling is pointsPerLevel (+ nothing)', () => {
    expect(ok(null, { level: 1, score: 720, remainPieces: 0 }, 0)).toBe(true)
    expect(ok(null, { level: 1, score: 721, remainPieces: 0 }, 0)).toBe(false)
  })

  it('level pace: one level per 8 seconds at the fastest', () => {
    expect(ok(null, { level: 2, score: 0, remainPieces: 10 }, 7999)).toBe(false)
    expect(ok(null, { level: 2, score: 0, remainPieces: 10 }, 8000)).toBe(true)
    expect(ok(null, { level: 11, score: 0, remainPieces: 10 }, 79_999)).toBe(false)
    expect(ok(null, { level: 11, score: 0, remainPieces: 10 }, 80_000)).toBe(true)
  })

  it('rejects an impossible level or score floor', () => {
    expect(ok(null, { level: 0, score: 0, remainPieces: 0 }, 1e6)).toBe(false)
    expect(ok(null, { level: 1, score: MIN_SCORE - 1, remainPieces: 0 }, 1e6)).toBe(false)
    expect(ok(null, { level: 1, score: MIN_SCORE, remainPieces: 0 }, 1e6)).toBe(true)
  })

  it('score ceiling by level: (level-1) * (points + bonus) + points', () => {
    const t = 3_600_000
    expect(ok(null, { level: 3, score: 2 * 1296 + 720, remainPieces: 0 }, t)).toBe(true)
    expect(ok(null, { level: 3, score: 2 * 1296 + 721, remainPieces: 0 }, t)).toBe(false)
  })

  it('score ceiling by time: 60 points per second plus one level worth', () => {
    // level 5 at 40 s: by level 4*1296+720 = 5904, by time 60*40+1296 = 3696
    expect(ok(null, { level: 5, score: 3696, remainPieces: 0 }, 40_000)).toBe(true)
    expect(ok(null, { level: 5, score: 3697, remainPieces: 0 }, 40_000)).toBe(false)
  })

  it('scales the ceilings with the room settings', () => {
    const big = { ...DEFAULT_PIKACHU_SETTINGS, pointsPerLevel: 2000, timeBonusMax: 2000 } // perLevel 4000, 186/s
    expect(ok(null, { level: 1, score: 2000, remainPieces: 0 }, 0, big)).toBe(true)
    expect(ok(null, { level: 1, score: 2001, remainPieces: 0 }, 0, big)).toBe(false)
    expect(ok(null, { level: 6, score: 186 * 40 + 4000, remainPieces: 0 }, 40_000, big)).toBe(true)
    expect(ok(null, { level: 6, score: 186 * 40 + 4001, remainPieces: 0 }, 40_000, big)).toBe(false)
    const small = { ...DEFAULT_PIKACHU_SETTINGS, pointsPerLevel: 100, timeBonusMax: 0 } // floor of 60/s applies
    expect(ok(null, { level: 6, score: 100 + 5 * 100, remainPieces: 0 }, 40_000, small)).toBe(true)
  })

  it('treats negative elapsed time as zero', () => {
    expect(ok(null, { level: 1, score: 10, remainPieces: 1 }, -5000)).toBe(true)
    expect(ok(null, { level: 2, score: 0, remainPieces: 1 }, -5000)).toBe(false)
  })

  it('is monotonic against the previous write', () => {
    const t = 600_000
    const prev = { level: 3, remainPieces: 50 }
    expect(ok(prev, { level: 2, score: 0, remainPieces: 50 }, t)).toBe(false) // level down
    expect(ok(prev, { level: 5, score: 0, remainPieces: 50 }, t)).toBe(false) // jumps two levels
    expect(ok(prev, { level: 4, score: 0, remainPieces: 144 }, t)).toBe(true) // next level resets the count
    expect(ok(prev, { level: 3, score: 0, remainPieces: 51 }, t)).toBe(false) // pieces came back
    expect(ok(prev, { level: 3, score: 0, remainPieces: 50 }, t)).toBe(true)
    expect(ok(prev, { level: 3, score: 0, remainPieces: 10 }, t)).toBe(true)
  })
})
