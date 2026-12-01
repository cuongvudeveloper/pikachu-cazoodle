// Targeted behaviour tests of PikachuGame on small, hand-built boards (6x6, 18 pairs).
import { describe, expect, it } from 'vitest'
import { PIKACHU_LEVELS, createSeededRandom } from '../../../src/shared/games/pikachu/board'
import { checkPath, fixMatrix, generateBoard, newMatrix } from '../../../src/shared/games/pikachu/engine'
import { PikachuGame, toProgress } from '../../../src/shared/games/pikachu/game'
import type { PikachuEvent, PikachuGameOptions } from '../../../src/shared/games/pikachu/game'
import { sanitizeProgress } from '../../../src/shared/games/pikachu/progress'
import { parsePikachuSettings } from '../../../src/shared/games/pikachu/settings'
import type { PikachuSettings } from '../../../src/shared/games/pikachu/settings'
import { copy, rngOf } from './helpers'

const SIZE = { cols: 6, rows: 6 }

function boards(n: number, seed = 1): number[][][] {
  const rng = rngOf(seed)
  return Array.from({ length: n }, () => generateBoard(6, 6, rng))
}

function make(opts: Partial<Omit<PikachuGameOptions, 'settings'>> & { settings?: Partial<PikachuSettings> } = {}): PikachuGame {
  const { settings, ...rest } = opts
  return new PikachuGame({
    mode: 'room',
    settings: parsePikachuSettings(settings ?? {}),
    rng: rngOf(42),
    boardSize: SIZE,
    boards: boards(10),
    ...rest,
  })
}

function findPair(game: PikachuGame): [number, number, number, number] | null {
  const mat = game.mat as number[][]
  for (let i = 1; i <= game.cols; i++) {
    for (let j = 1; j <= game.rows; j++) {
      if (mat[i][j] === 0) continue
      for (let a = 1; a <= game.cols; a++) {
        for (let b = 1; b <= game.rows; b++) {
          if ((a !== i || b !== j) && mat[a][b] === mat[i][j] && checkPath(mat, game.cols, game.rows, i, j, a, b)) {
            return [i, j, a, b]
          }
        }
      }
    }
  }
  return null
}

/** Plays one connectable pair and resolves it. Returns all events. */
function playPair(game: PikachuGame): PikachuEvent[] {
  const pair = findPair(game)
  if (!pair) throw new Error('no pair on the board')
  const events = [...game.pick(pair[0], pair[1]), ...game.pick(pair[2], pair[3]), ...game.resolveMatch()]
  return events
}

/** Clears the current level; stops when the level ends or the game is over. */
function clearLevel(game: PikachuGame): PikachuEvent[] {
  const events: PikachuEvent[] = []
  const startLevel = game.level
  while (!game.gameOver && !game.awaitingContinue && game.level === startLevel) events.push(...playPair(game))
  return events
}

const types = (events: PikachuEvent[]) => events.map((e) => e.type)

describe('scoring', () => {
  it('a full clear adds exactly pointsPerLevel, whatever the rounding (pairs do not divide the points)', () => {
    for (const pointsPerLevel of [720, 770, 100, 1010, 2000, 130]) {
      const game = make({ settings: { pointsPerLevel, timeBonusMax: 0 } })
      game.newGame()
      let last = 0
      let awarded = 0
      for (let k = 1; k <= 18; k++) {
        playPair(game)
        const step = game.score - last
        expect(step).toBe(Math.round((pointsPerLevel * k) / 18) - Math.round((pointsPerLevel * (k - 1)) / 18))
        awarded += step
        last = game.score
      }
      expect(awarded).toBe(pointsPerLevel)
      expect(game.score).toBe(pointsPerLevel)
    }
  })

  it('adds the time bonus on top: round(timeBonusMax * timeLeft / timeLimit)', () => {
    const game = make()
    game.newGame()
    expect(game.timeLimit).toBe(6 * 6 * 4)
    for (let n = 0; n < 10; n++) game.tick(1)
    game.tick(0.3)
    const left = game.timeLeft
    expect(left).toBeCloseTo(144 - 10.3, 9)
    const events = clearLevel(game)
    const cleared = events.find((e) => e.type === 'level_cleared')
    const expectedBonus = Math.round((576 * left) / 144)
    expect(cleared).toEqual({ type: 'level_cleared', level: 1, bonus: expectedBonus, score: 720 + expectedBonus })
    expect(game.score).toBe(720 + expectedBonus)
  })

  it('gives the full bonus for an untouched clock and none when the bonus is 0', () => {
    const a = make()
    a.newGame()
    const c = clearLevel(a).find((e) => e.type === 'level_cleared')
    expect(c).toMatchObject({ bonus: 576, score: 720 + 576 })
    const b = make({ settings: { timeBonusMax: 0 } })
    b.newGame()
    expect(clearLevel(b).find((e) => e.type === 'level_cleared')).toMatchObject({ bonus: 0, score: 720 })
  })

  it('tracks the best score and never lowers it with penalties', () => {
    const game = make({ best: 500, settings: { shufflePenalty: 100 } })
    game.newGame()
    expect(game.best).toBe(500)
    playPair(game)
    expect(game.best).toBe(500) // 40 points is still below the carried-in best
    clearLevel(game)
    expect(game.best).toBe(game.score)
    const peak = game.best
    game.continueToNextLevel()
    game.shuffle()
    expect(game.score).toBe(peak - 100)
    expect(game.best).toBe(peak)
  })

  it('ignores a non-finite carried-in best', () => {
    expect(make({ best: Number.NaN }).best).toBe(0)
  })
})

describe('level flow', () => {
  it('level cleared: level++, shuffle bonus, clock stops until continueToNextLevel()', () => {
    const game = make({ settings: { shuffleLimit: 3, shuffleBonusPerLevel: 2 } })
    game.newGame()
    const events = clearLevel(game)
    expect(types(events)).toContain('level_cleared')
    expect(game.level).toBe(2)
    expect(game.blood).toBe(5)
    expect(game.awaitingContinue).toBe(true)
    expect(game.clockRunning).toBe(false)
    expect(game.tick(1)).toEqual([])
    game.resume()
    expect(game.clockRunning).toBe(false) // the modal is still open
    expect(game.pick(1, 1)).toEqual([])
    expect(game.hint()).toEqual([])
    expect(game.shuffle()).toEqual([])

    const next = game.continueToNextLevel()
    expect(next).toEqual([{ type: 'level_start', level: 2 }])
    expect(game.awaitingContinue).toBe(false)
    expect(game.clockRunning).toBe(true)
    expect(game.timeLeft).toBe(game.timeLimit)
    expect(game.remainPairs).toBe(18)
    expect(game.pairsDone).toBe(0)
    expect(game.levelAwarded).toBe(0)
    expect(game.continueToNextLevel()).toEqual([]) // only once
  })

  it('keeps hints for the whole match and resets nothing but the level on a new level', () => {
    const game = make({ settings: { hintLimit: 3 } })
    game.newGame()
    game.hint()
    game.hint()
    clearLevel(game)
    game.continueToNextLevel()
    expect(game.hintsLeft).toBe(1)
  })

  it('newGame resets level, lives, hints and score but keeps the best', () => {
    const game = make({ settings: { shuffleLimit: 4, hintLimit: 2 } })
    game.newGame()
    clearLevel(game)
    game.continueToNextLevel()
    game.hint()
    game.shuffle()
    const best = game.best
    expect(best).toBeGreaterThan(0)
    const events = game.newGame()
    expect(types(events)).toEqual(['sound', 'level_start'])
    expect(events[0]).toEqual({ type: 'sound', cue: 'start' })
    expect(game.level).toBe(1)
    expect(game.blood).toBe(4)
    expect(game.hintsLeft).toBe(2)
    expect(game.score).toBe(0)
    expect(game.best).toBe(best)
    expect(game.gameOver).toBe(false)
  })

  it('applies gravity only from level 2', () => {
    const bs = boards(10, 9)
    const game = make({ boards: bs })
    game.newGame()
    // Level 1: the board is untouched except for the matched pair.
    const expected1 = copy(bs[0])
    const pair1 = findPair(game) as [number, number, number, number]
    game.pick(pair1[0], pair1[1])
    game.pick(pair1[2], pair1[3])
    expected1[pair1[0]][pair1[1]] = 0
    expected1[pair1[2]][pair1[3]] = 0
    game.resolveMatch()
    expect(game.mat).toEqual(expected1)

    while (game.level === 1) playPair(game)
    game.continueToNextLevel()
    expect(game.level).toBe(2)
    const expected2 = copy(bs[1])
    const pair2 = findPair(game) as [number, number, number, number]
    game.pick(pair2[0], pair2[1])
    game.pick(pair2[2], pair2[3])
    expected2[pair2[0]][pair2[1]] = 0
    expected2[pair2[2]][pair2[3]] = 0
    fixMatrix(expected2, 6, 6, 2)
    game.resolveMatch()
    expect(game.mat).toEqual(expected2)
  })
})

describe('solo versus room', () => {
  it('solo ends with game over "cleared" after level 10 and does not start level 11', () => {
    const game = make({ mode: 'solo', boards: undefined, settings: { shuffleLimit: 30, shuffleBonusPerLevel: 5 } })
    game.newGame()
    let cleared = 0
    let last: PikachuEvent[] = []
    for (let n = 0; n < 200 && !game.gameOver; n++) {
      last = clearLevel(game)
      if (game.awaitingContinue) {
        cleared++
        game.continueToNextLevel()
      }
    }
    expect(game.gameOver).toBe(true)
    expect(game.gameOverReason).toBe('cleared')
    expect(game.level).toBe(PIKACHU_LEVELS)
    expect(cleared).toBe(PIKACHU_LEVELS - 1)
    const over = last.find((e) => e.type === 'game_over')
    expect(over).toMatchObject({ reason: 'cleared', level: PIKACHU_LEVELS })
    expect(last.some((e) => e.type === 'level_cleared')).toBe(false)
    expect(game.awaitingContinue).toBe(false)
    expect(game.clockRunning).toBe(false)
    expect(game.continueToNextLevel()).toEqual([])
    expect(game.score).toBeGreaterThanOrEqual(PIKACHU_LEVELS * 720)
  })

  it('room keeps going past level 10 with freshly generated random boards', () => {
    const seed = 77
    let current = rngOf(1)
    const game = make({ rng: () => current(), settings: { shuffleLimit: 30, shuffleBonusPerLevel: 5 } })
    game.newGame()
    for (let lvl = 1; lvl <= 10; lvl++) {
      clearLevel(game)
      expect(game.gameOver).toBe(false)
      expect(game.awaitingContinue).toBe(true)
      if (lvl === 10) current = rngOf(seed) // level 11 is the first board drawn from the rng
      game.continueToNextLevel()
    }
    expect(game.level).toBe(11)
    expect(game.gameOver).toBe(false)
    expect(game.mat).toEqual(generateBoard(6, 6, rngOf(seed)))
    expect(game.mat).not.toEqual(boards(10)[0])
  })

  it('room levels 1..10 use the supplied boards, each exactly as given and not mutated', () => {
    const bs = boards(10, 5)
    const frozen = JSON.parse(JSON.stringify(bs)) as number[][][]
    const game = make({ boards: bs })
    game.newGame()
    expect(game.mat).toEqual(frozen[0])
    clearLevel(game)
    game.continueToNextLevel()
    expect(game.mat).toEqual(fixedLevel2Start(frozen[1]))
    expect(bs).toEqual(frozen)
  })

  it('solo ignores room boards and generates its own', () => {
    const bs = boards(10, 5)
    const game = make({ mode: 'solo', boards: bs, rng: rngOf(3) })
    game.newGame()
    expect(game.mat).toEqual(generateBoard(6, 6, rngOf(3)))
  })

  it('falls back to a generated board when a supplied board has the wrong size', () => {
    const wrong = [generateBoard(8, 8, rngOf(1))]
    const game = make({ boards: wrong, rng: rngOf(4) })
    game.newGame()
    expect(game.mat).toEqual(generateBoard(6, 6, rngOf(4)))
  })
})

function fixedLevel2Start(b: number[][]): number[][] {
  return copy(b) // a fresh level starts with the raw board; gravity only runs after a match
}

describe('pick', () => {
  it('selects, deselects, re-selects after a wrong pair and matches', () => {
    const bs = boards(10, 3)
    const game = make({ boards: bs })
    game.newGame()
    const mat = game.mat as number[][]
    // Find a connectable pair and a wrong pair (different kinds).
    const [i1, j1, i2, j2] = findPair(game) as [number, number, number, number]
    let wrong: [number, number] = [0, 0]
    outer: for (let i = 1; i <= 6; i++) for (let j = 1; j <= 6; j++) if (mat[i][j] !== mat[i1][j1]) { wrong = [i, j]; break outer }

    expect(game.pick(i1, j1)).toEqual([{ type: 'sound', cue: 'select' }, { type: 'select', cell: { i: i1, j: j1 } }])
    expect(game.firstSel).toEqual({ i: i1, j: j1 })
    expect(game.pick(i1, j1)).toEqual([{ type: 'deselect' }])
    expect(game.firstSel).toBeNull()

    game.pick(i1, j1)
    expect(game.pick(wrong[0], wrong[1])).toEqual([
      { type: 'sound', cue: 'wrong' },
      { type: 'select', cell: { i: wrong[0], j: wrong[1] } },
    ])
    expect(game.firstSel).toEqual({ i: wrong[0], j: wrong[1] })

    game.pick(i1, j1) // wrong again -> selects (i1, j1)
    const events = game.pick(i2, j2)
    expect(events[0]).toEqual({ type: 'sound', cue: 'match' })
    const match = events[1] as Extract<PikachuEvent, { type: 'match' }>
    expect(match.type).toBe('match')
    expect(match.a).toEqual({ i: i1, j: j1 })
    expect(match.b).toEqual({ i: i2, j: j2 })
    expect(match.path[0]).toEqual({ x: i2, y: j2 })
    expect(match.path[match.path.length - 1]).toEqual({ x: i1, y: j1 })
    expect(match.path.length).toBeLessThanOrEqual(4)
    expect(game.busy).toBe(true)
    expect(game.firstSel).toBeNull()
    expect(game.mat?.[i1][j1]).toBe(0)
    expect(game.mat?.[i2][j2]).toBe(0)
  })

  it('ignores clicks while busy, out of range, on empty cells, non-integers and before newGame', () => {
    const fresh = make()
    expect(fresh.pick(1, 1)).toEqual([])
    expect(fresh.mat).toBeNull()
    expect(fresh.snapshot().mat).toBeNull()

    const game = make()
    game.newGame()
    for (const [i, j] of [[0, 1], [1, 0], [7, 1], [1, 7], [-1, -1], [1.5, 2], [Number.NaN, 1]]) {
      expect(game.pick(i, j)).toEqual([])
    }
    const pair = findPair(game) as [number, number, number, number]
    game.pick(pair[0], pair[1])
    game.pick(pair[2], pair[3])
    expect(game.busy).toBe(true)
    expect(game.pick(1, 1)).toEqual([])
    expect(game.shuffle()).toEqual([])
    expect(game.hint()).toEqual([])
    expect(game.pick(pair[0], pair[1])).toEqual([]) // now empty
    game.resolveMatch()
    expect(game.busy).toBe(false)
    expect(game.resolveMatch()).toEqual([]) // nothing pending
    expect(game.pick(pair[0], pair[1])).toEqual([]) // empty cell
  })

  it('does not score a wrong pair', () => {
    const game = make()
    game.newGame()
    const mat = game.mat as number[][]
    game.pick(1, 1)
    let other: [number, number] = [1, 2]
    for (let j = 1; j <= 6; j++) if (mat[1][j] !== mat[1][1] && j !== 1) { other = [1, j]; break }
    game.pick(other[0], other[1])
    expect(game.score).toBe(0)
    expect(game.remainPairs).toBe(18)
  })
})

describe('hint', () => {
  it('shows a connectable pair and consumes one of the whole-match hints', () => {
    const game = make({ settings: { hintLimit: 2 } })
    game.newGame()
    const events = game.hint()
    expect(game.hintsLeft).toBe(1)
    const hint = events.find((e) => e.type === 'hint') as Extract<PikachuEvent, { type: 'hint' }>
    expect(hint).toBeTruthy()
    const mat = game.mat as number[][]
    expect(mat[hint.a.i][hint.a.j]).toBe(mat[hint.b.i][hint.b.j])
    expect(checkPath(mat, 6, 6, hint.a.i, hint.a.j, hint.b.i, hint.b.j)).not.toBeNull()
    expect(game.score).toBe(0) // default penalty is 0
  })

  it('the last hint announces itself and further hints are refused with the limit in the message', () => {
    const game = make({ settings: { hintLimit: 2 } })
    game.newGame()
    game.hint()
    const last = game.hint()
    expect(last).toEqual(expect.arrayContaining([{ type: 'toast', message: 'Đây là lượt gợi ý cuối cùng của ván' }]))
    expect(game.hintsLeft).toBe(0)
    expect(game.hint()).toEqual([{ type: 'toast', message: 'Hết lượt gợi ý — mỗi ván chỉ có 2 lượt' }])
    expect(game.hintsLeft).toBe(0)
  })

  it('applies the penalty only when it is greater than zero', () => {
    const paid = make({ settings: { hintPenalty: 40 } })
    paid.newGame()
    paid.hint()
    expect(paid.score).toBe(-40)
    const free = make({ settings: { hintPenalty: 0 } })
    free.newGame()
    free.hint()
    expect(free.score).toBe(0)
  })

  it('costs nothing when no pair can be found', () => {
    const m = newMatrix(6, 6)
    m[1][1] = 1
    m[2][2] = 2 // two tiles of different kinds: nothing to connect
    const game = make({ boards: [m], settings: { hintPenalty: 50, hintLimit: 3 } })
    game.newGame()
    expect(game.hint()).toEqual([{ type: 'toast', message: 'Không tìm được cặp nào' }])
    expect(game.hintsLeft).toBe(3)
    expect(game.score).toBe(0)
  })

  it('is refused with zero hints configured, without touching the rng', () => {
    let draws = 0
    const rng = () => { draws++; return 0.5 }
    const game = make({ rng, settings: { hintLimit: 0 } })
    game.newGame()
    const before = draws
    expect(game.hint()).toEqual([{ type: 'toast', message: 'Hết lượt gợi ý — mỗi ván chỉ có 0 lượt' }])
    expect(draws).toBe(before)
  })
})

describe('shuffle', () => {
  it('spends a life and the penalty, repositions tiles but keeps the multiset', () => {
    const game = make({ settings: { shuffleLimit: 3, shufflePenalty: 70 } })
    game.newGame()
    const before = (game.mat as number[][]).flat().sort((a, b) => a - b)
    game.pick(1, 1)
    const events = game.shuffle()
    expect(events).toEqual([
      { type: 'sound', cue: 'start' },
      { type: 'shuffle', auto: false },
      { type: 'toast', message: 'Đã đổi vị trí (-70 điểm, còn 2 lượt)' },
    ])
    expect(game.blood).toBe(2)
    expect(game.score).toBe(-70)
    expect(game.firstSel).toBeNull()
    expect((game.mat as number[][]).flat().sort((a, b) => a - b)).toEqual(before)
  })

  it('is refused with no lives left and charges nothing', () => {
    const game = make({ settings: { shuffleLimit: 0 } })
    game.newGame()
    expect(game.shuffle()).toEqual([{ type: 'toast', message: 'Bạn đã hết lượt đổi vị trí' }])
    expect(game.score).toBe(0)
    expect(game.blood).toBe(0)
  })
})

describe('deadlock', () => {
  /** A board whose first match leaves two unconnectable tiles (kinds 2 and 3). */
  function deadlockBoard(): number[][] {
    const m = newMatrix(6, 6)
    m[1][1] = 1
    m[2][1] = 1
    m[1][6] = 2
    m[6][6] = 3
    return m
  }

  it('with lives left: repairs the board, spends one life and keeps playing', () => {
    const game = make({ boards: [deadlockBoard()], settings: { shuffleLimit: 3 } })
    game.newGame()
    game.pick(1, 1)
    game.pick(2, 1)
    const events = game.resolveMatch()
    expect(events).toEqual([
      { type: 'sound', cue: 'start' },
      { type: 'shuffle', auto: true },
      { type: 'toast', message: 'Không còn cặp nào — đã tự đổi vị trí (còn 2 lượt)' },
    ])
    expect(game.blood).toBe(2)
    expect(game.gameOver).toBe(false)
    expect(game.clockRunning).toBe(true)
    expect(game.busy).toBe(false)
  })

  it('with the last life: the run ends with reason no_shuffles', () => {
    const game = make({ boards: [deadlockBoard()], settings: { shuffleLimit: 1 } })
    game.newGame()
    game.pick(1, 1)
    game.pick(2, 1)
    const events = game.resolveMatch()
    expect(events).toEqual([
      { type: 'sound', cue: 'lose' },
      { type: 'game_over', reason: 'no_shuffles', score: game.score, level: 1 },
    ])
    expect(game.gameOver).toBe(true)
    expect(game.gameOverReason).toBe('no_shuffles')
    expect(game.blood).toBe(0)
    expect(game.clockRunning).toBe(false)
  })

  it('with 0 lives from the start: the first deadlock ends the run (blood goes below zero)', () => {
    const game = make({ boards: [deadlockBoard()], settings: { shuffleLimit: 0 } })
    game.newGame()
    game.pick(1, 1)
    game.pick(2, 1)
    game.resolveMatch()
    expect(game.gameOver).toBe(true)
    expect(game.gameOverReason).toBe('no_shuffles')
    expect(game.blood).toBe(-1)
  })

  it('after game over every input is inert', () => {
    const game = make({ boards: [deadlockBoard()], settings: { shuffleLimit: 0 } })
    game.newGame()
    game.pick(1, 1)
    game.pick(2, 1)
    game.resolveMatch()
    expect(game.pick(1, 6)).toEqual([])
    expect(game.hint()).toEqual([])
    expect(game.shuffle()).toEqual([])
    expect(game.tick(1)).toEqual([])
    expect(game.continueToNextLevel()).toEqual([])
    expect(game.newGame().length).toBeGreaterThan(0) // a new game is always possible
    expect(game.gameOver).toBe(false)
  })
})

describe('clock', () => {
  it('subtracts the delta, clamping a long gap to one second', () => {
    const game = make()
    game.newGame()
    game.tick(0.25)
    expect(game.timeLeft).toBe(144 - 0.25)
    game.tick(30)
    expect(game.timeLeft).toBe(144 - 0.25 - 1)
  })

  it('ignores zero, negative and non-finite deltas', () => {
    const game = make()
    game.newGame()
    for (const dt of [0, -1, Number.NaN]) expect(game.tick(dt)).toEqual([])
    expect(game.timeLeft).toBe(144)
    // Infinity is clamped to one second like any long gap.
    game.tick(Number.POSITIVE_INFINITY)
    expect(game.timeLeft).toBe(143)
  })

  it('time up ends the game with reason time_up and a zero clock', () => {
    const game = make({ settings: { secPerPiece: 1 } }) // 36 s
    game.newGame()
    let events: PikachuEvent[] = []
    for (let n = 0; n < 40 && !game.gameOver; n++) events = game.tick(1)
    expect(game.gameOver).toBe(true)
    expect(game.gameOverReason).toBe('time_up')
    expect(game.timeLeft).toBe(0)
    expect(events).toEqual([
      { type: 'sound', cue: 'lose' },
      { type: 'game_over', reason: 'time_up', score: 0, level: 1 },
    ])
    expect(game.clockRunning).toBe(false)
    expect(game.tick(1)).toEqual([])
  })

  it('pause stops the clock and resume restarts it', () => {
    const game = make()
    game.newGame()
    game.pause()
    expect(game.tick(1)).toEqual([])
    expect(game.timeLeft).toBe(144)
    game.resume()
    game.tick(1)
    expect(game.timeLeft).toBe(143)
  })

  it('resume does nothing after game over or before the game starts', () => {
    const game = make({ settings: { secPerPiece: 1 } })
    game.resume()
    expect(game.clockRunning).toBe(false)
    game.newGame()
    for (let n = 0; n < 40; n++) game.tick(1)
    game.resume()
    expect(game.clockRunning).toBe(false)
  })

  it('the level clock is cols x rows x secPerPiece and resets for every level', () => {
    const game = make({ settings: { secPerPiece: 7 } })
    game.newGame()
    expect(game.timeLimit).toBe(252)
    game.tick(1)
    clearLevel(game)
    game.continueToNextLevel()
    expect(game.timeLeft).toBe(252)
  })
})

describe('resize', () => {
  it('restarts the current level on the new size keeping level, score, lives and hints', () => {
    const game = make({ mode: 'solo', boards: undefined, settings: { shuffleLimit: 5, shuffleBonusPerLevel: 1 } })
    game.newGame()
    clearLevel(game)
    game.continueToNextLevel()
    game.hint()
    playPair(game)
    const { level, score, blood, hintsLeft } = game
    expect(score).toBeGreaterThan(0)
    const events = game.resize(8, 6)
    expect(events).toEqual([{ type: 'level_start', level }])
    expect(game.cols).toBe(8)
    expect(game.rows).toBe(6)
    expect(game.mat?.length).toBe(10)
    expect(game.mat?.[0].length).toBe(8)
    expect(game.level).toBe(level)
    expect(game.score).toBe(score) // points of the abandoned board are kept, like the original
    expect(game.blood).toBe(blood)
    expect(game.hintsLeft).toBe(hintsLeft)
    expect(game.remainPairs).toBe(24)
    expect(game.levelPairs).toBe(24)
    expect(game.pairsDone).toBe(0)
    expect(game.timeLimit).toBe(8 * 6 * 4)
    expect(game.timeLeft).toBe(game.timeLimit)
  })

  it('is ignored in room mode, while busy and after game over', () => {
    const room = make()
    room.newGame()
    expect(room.resize(8, 6)).toEqual([])
    expect(room.cols).toBe(6)

    const solo = make({ mode: 'solo', boards: undefined })
    solo.newGame()
    const pair = findPair(solo) as [number, number, number, number]
    solo.pick(pair[0], pair[1])
    solo.pick(pair[2], pair[3])
    expect(solo.resize(8, 6)).toEqual([])
    solo.resolveMatch()
    expect(solo.resize(8, 6).length).toBe(1)
  })
})

describe('snapshot and progress payload', () => {
  it('snapshot returns copies that cannot corrupt the game', () => {
    const game = make()
    game.newGame()
    game.pick(1, 1)
    const snap = game.snapshot()
    ;(snap.mat as number[][])[1][1] = 0
    ;(snap.firstSel as { i: number; j: number }).i = 5
    expect(game.mat?.[1][1]).not.toBe(0)
    expect(game.firstSel).toEqual({ i: 1, j: 1 })
    expect(snap.hintLimit).toBe(3)
    expect(snap.mode).toBe('room')
  })

  it('toProgress mirrors the original payload and survives sanitizeProgress', () => {
    const game = make()
    game.newGame()
    game.tick(0.37)
    game.pick(1, 1)
    const path = [{ x: 2, y: 2 }, { x: 1, y: 1 }]
    const now = 1_700_000_000_000
    const p = toProgress(game.snapshot(), { lastPath: path, pathTs: now - 1000, now })
    expect(p.score).toBe(0)
    expect(p.level).toBe(1)
    expect(p.blood).toBe(10)
    expect(p.best).toBe(0)
    expect(p.timeLimit).toBe(144)
    expect(p.timeLeft).toBe(Math.round((144 - 0.37) * 10) / 10)
    expect(p.totalPieces).toBe(36)
    expect(p.remainPieces).toBe(36)
    expect(p.cols).toBe(6)
    expect(p.rows).toBe(6)
    expect(p.firstSel).toEqual({ i: 1, j: 1 })
    expect(p.lastPath).toEqual(path)
    expect(p.pathTs).toBe(now - 1000)
    expect(p.updatedAt).toBe(now)
    expect(p.mat).toEqual(game.mat)
    // The server keeps whole seconds (clampNum truncates), everything else survives unchanged.
    expect(sanitizeProgress(p, now)).toEqual({ ...p, timeLeft: 143 })
  })

  it('toProgress drops a stale path and handles a game that has not started', () => {
    const game = make()
    const now = 5_000_000
    const stale = toProgress(game.snapshot(), { lastPath: [{ x: 1, y: 1 }], pathTs: now - 1500, now })
    expect(stale.lastPath).toBeNull()
    expect(stale.mat).toBeUndefined()
    const none = toProgress(game.snapshot(), { now })
    expect(none.lastPath).toBeNull()
    expect(none.pathTs).toBe(0)
  })

  it('remainPieces counts down by two per match', () => {
    const game = make()
    game.newGame()
    playPair(game)
    expect(toProgress(game.snapshot(), { now: 1 }).remainPieces).toBe(34)
  })
})

describe('determinism', () => {
  it('the same rng and the same actions reproduce the same game', () => {
    const run = () => {
      const game = make({ mode: 'solo', boards: undefined, rng: createSeededRandom(5), settings: { hintPenalty: 10 } })
      const log: PikachuEvent[] = [...game.newGame()]
      for (let n = 0; n < 60; n++) {
        log.push(...playPair(game))
        if (n % 7 === 0) log.push(...game.shuffle(), ...game.hint())
        if (game.awaitingContinue) log.push(...game.continueToNextLevel())
      }
      return { log, snap: game.snapshot() }
    }
    expect(run()).toEqual(run())
  })
})
