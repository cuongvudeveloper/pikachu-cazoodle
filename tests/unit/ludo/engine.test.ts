import { describe, expect, it } from 'vitest'
import {
  advanceLudoOnTimeout,
  applyLudoAction,
  createLudoState,
  dropLudoPlayer,
  earnsExtraTurn,
  hasWon,
  isLudoState,
  listLegalMoves,
  ludoTrackSquare,
  parseLudoAction,
  rankLudo,
  scoreOf,
} from '../../../src/shared/games/ludo/engine'
import { parseLudoSettings } from '../../../src/shared/games/ludo/settings'
import type { LudoAction, LudoMove, LudoSettings, LudoState } from '../../../src/shared/games/ludo/types'
import { LUDO_GATE, LUDO_HOME_START, LUDO_LAST, LUDO_MAX_EXTRA_TURNS, LUDO_STABLE } from '../../../src/shared/games/ludo/types'

const NOW = 1_000_000
const S = LUDO_STABLE
const settings = (over: Record<string, unknown> = {}): LudoSettings => parseLudoSettings(over)

/** An rng that yields the given dice values in order (then repeats the last one). */
function dice(...values: number[]): () => number {
  let i = 0
  return () => (values[Math.min(i++, values.length - 1)] - 1) / 6 + 0.05
}

function start(names: string[] = ['a', 'b'], over: Record<string, unknown> = {}): LudoState {
  return createLudoState(settings(over), names, NOW, () => 0)
}

/** A state in the move phase for seat index `turn` with the given dice and horses per seat. */
function moveState(horses: number[][], values: number[], over: Record<string, unknown> = {}, names = ['a', 'b'], turn = 0): LudoState {
  const st = start(names, over)
  horses.forEach((h, i) => {
    st.seats[i].horses = h
  })
  st.turn = turn
  st.phase = 'move'
  st.dice = values.map((value) => ({ value, used: false }))
  return st
}

const movesOf = (st: LudoState, over: Record<string, unknown> = {}): LudoMove[] => listLegalMoves(st, settings(over))
const forHorse = (moves: LudoMove[], horse: number): LudoMove[] => moves.filter((m) => m.horse === horse)

function act(st: LudoState, s: LudoSettings, action: LudoAction, rng: () => number = dice(1), actor?: string) {
  return applyLudoAction(st, s, actor ?? st.seats[st.turn].username, action, NOW, rng)
}

function ok(st: LudoState, s: LudoSettings, action: LudoAction, rng?: () => number): LudoState {
  const res = act(st, s, action, rng)
  if (!res.ok) throw new Error(`action failed: ${res.error}`)
  return res.state
}

describe('state creation', () => {
  it('seats two players opposite each other, four horses each, in the stable', () => {
    const st = start(['a', 'b'])
    expect(st.seats.map((x) => x.seat)).toEqual([0, 2])
    expect(st.seats.every((x) => x.horses.length === 4 && x.horses.every((h) => h === S))).toBe(true)
    expect(st).toMatchObject({ version: 2, phase: 'roll', dice: [], winner: null, reason: null, extraTurns: 0 })
    expect(st.deadline).toBe(NOW + 45_000)
    expect(isLudoState(st)).toBe(true)
  })

  it('uses seats 0,1,2 for three players and 0..3 for four', () => {
    expect(start(['a', 'b', 'c']).seats.map((x) => x.seat)).toEqual([0, 1, 2])
    expect(start(['a', 'b', 'c', 'd']).seats.map((x) => x.seat)).toEqual([0, 1, 2, 3])
    expect(() => createLudoState(settings(), [], NOW)).toThrow(RangeError)
    expect(() => createLudoState(settings(), ['a', 'b', 'c', 'd', 'e'], NOW)).toThrow(RangeError)
  })

  it('picks the first player with the rng', () => {
    expect(createLudoState(settings(), ['a', 'b'], NOW, () => 0.99).turn).toBe(1)
  })

  it('maps progress to absolute track squares', () => {
    expect(ludoTrackSquare(0, 0)).toBe(0)
    expect(ludoTrackSquare(2, 0)).toBe(28)
    expect(ludoTrackSquare(3, 55)).toBe((42 + 55) % 56)
    expect(ludoTrackSquare(1, S)).toBeNull()
    expect(ludoTrackSquare(1, LUDO_HOME_START)).toBeNull()
  })
})

describe('leaving the stable (exit)', () => {
  const all = [[S, S, S, S], [S, S, S, S]]
  it('exit 6: only a 6 brings a horse out', () => {
    expect(movesOf(moveState(all, [5]))).toHaveLength(0)
    expect(movesOf(moveState(all, [1]))).toHaveLength(0)
    const m = movesOf(moveState(all, [6]))
    expect(m).toHaveLength(4)
    expect(m.every((x) => x.from === S && x.to === 0 && x.dir === 1)).toBe(true)
  })

  it('exit 1-6: a 1 or a 6 brings a horse out, other rolls do not', () => {
    const o = { exit: '1-6' }
    expect(movesOf(moveState(all, [1], o), o)).toHaveLength(4)
    expect(movesOf(moveState(all, [6], o), o)).toHaveLength(4)
    expect(movesOf(moveState(all, [2], o), o)).toHaveLength(0)
    expect(movesOf(moveState(all, [5], o), o)).toHaveLength(0)
  })

  it('one die: an own horse on the start square blocks another exit', () => {
    const m = movesOf(moveState([[0, S, S, S], [S, S, S, S]], [6]))
    expect(m.filter((x) => x.from === S)).toHaveLength(0)
  })

  it('two dice: a second horse may join the start square', () => {
    const o = { dice: '2' }
    const m = movesOf(moveState([[0, S, S, S], [S, S, S, S]], [6, 6], o), o)
    expect(m.filter((x) => x.from === S)).toHaveLength(3)
  })

  it('double 6 with two dice brings two horses out, one per die', () => {
    const o = { dice: '2' }
    const s = settings(o)
    let st = moveState([[S, S, S, S], [S, S, S, S]], [6, 6], o)
    expect(new Set(movesOf(st, o).map((m) => m.die))).toEqual(new Set([0])) // a double offers each move once
    st = ok(st, s, { type: 'move', horse: 0 })
    expect(st.seats[0].horses).toEqual([0, S, S, S])
    expect(st.dice.map((d) => d.used)).toEqual([true, false])
    expect(st.phase).toBe('move')
    st = ok(st, s, { type: 'move', horse: 1 })
    expect(st.seats[0].horses).toEqual([0, 0, S, S])
  })
})

describe('captures', () => {
  it('landing exactly on an opponent sends it to the stable', () => {
    // seat 2 progress 33 = square 28+33=61%56=5; seat 0 horse at 3 + 2 = 5
    const st = moveState([[3, S, S, S], [33, S, S, S]], [2])
    const m = movesOf(st)
    expect(m).toHaveLength(1)
    expect(m[0].capture).toEqual([{ seatIdx: 1, horse: 0 }])
    const next = ok(st, settings(), { type: 'move', horse: 0 })
    expect(next.seats[0].horses[0]).toBe(5)
    expect(next.seats[1].horses[0]).toBe(S)
    expect(next.log.some((e) => e.type === 'capture' && e.victim === 'b')).toBe(true)
  })

  it('passing over an opponent captures nothing (jump on)', () => {
    const o = { jump: true }
    const st = moveState([[3, S, S, S], [33, S, S, S]], [4], o)
    const next = ok(st, settings(o), { type: 'move', horse: 0 })
    expect(next.seats[1].horses[0]).toBe(33)
  })

  it('cannot land on an own horse', () => {
    const st = moveState([[3, 4, S, S], [S, S, S, S]], [1])
    expect(forHorse(movesOf(st), 0)).toHaveLength(0)
    expect(forHorse(movesOf(st), 1)).toHaveLength(1)
  })

  it('captureOnStart on: coming out kicks an opponent on the start square', () => {
    // seat 2 progress 28 = square 0 = seat 0 start
    const st = moveState([[S, S, S, S], [28, S, S, S]], [6])
    const m = movesOf(st)
    expect(m).toHaveLength(4)
    expect(m[0].capture).toEqual([{ seatIdx: 1, horse: 0 }])
    const next = ok(st, settings(), { type: 'move', horse: 2 })
    expect(next.seats[1].horses[0]).toBe(S)
    expect(next.seats[0].horses[2]).toBe(0)
  })

  it('captureOnStart off: an opponent on the start square blocks the exit', () => {
    const o = { captureOnStart: false }
    expect(movesOf(moveState([[S, S, S, S], [28, S, S, S]], [6], o), o)).toHaveLength(0)
  })

  it('does not capture horses of eliminated players', () => {
    const st = moveState([[3, S, S, S], [33, S, S, S]], [2])
    st.seats[1].eliminated = true
    const m = movesOf(st)
    expect(m[0].capture).toEqual([])
  })
})

describe('passing other horses (jump)', () => {
  it('blocks a horse whose path holds another horse, unless jump is on', () => {
    const st = moveState([[3, S, S, S], [33, S, S, S]], [4]) // opponent on 5 in the way
    expect(movesOf(st)).toHaveLength(0)
    const o = { jump: true }
    const m = movesOf(moveState([[3, S, S, S], [33, S, S, S]], [4], o), o)
    expect(m).toHaveLength(1)
    expect(m[0].to).toBe(7)
  })

  it('an own horse in the path blocks too', () => {
    expect(forHorse(movesOf(moveState([[3, 5, S, S], [S, S, S, S]], [4])), 0)).toHaveLength(0)
    const o = { jump: true }
    expect(forHorse(movesOf(moveState([[3, 5, S, S], [S, S, S, S]], [4], o), o), 0)).toHaveLength(1)
  })

  it('blocks passing own horses in the home column', () => {
    const o = { home: 'free' }
    const st = moveState([[LUDO_GATE, LUDO_HOME_START + 1, S, S], [S, S, S, S]], [4], o)
    expect(forHorse(movesOf(st, o), 0)).toHaveLength(0)
    const j = { home: 'free', jump: true }
    const sj = moveState([[LUDO_GATE, LUDO_HOME_START + 1, S, S], [S, S, S, S]], [4], j)
    expect(forHorse(movesOf(sj, j), 0)).toHaveLength(1)
  })
})

describe('home column', () => {
  it('exact: cannot run past the gate from the track, can stop on it', () => {
    expect(forHorse(movesOf(moveState([[50, S, S, S], [S, S, S, S]], [6])), 0)).toHaveLength(0)
    const m = forHorse(movesOf(moveState([[50, S, S, S], [S, S, S, S]], [5])), 0)
    expect(m[0].to).toBe(LUDO_GATE)
  })

  it('exact: from the gate a roll n reaches step n', () => {
    for (let n = 1; n <= 6; n++) {
      const m = movesOf(moveState([[LUDO_GATE, S, S, S], [S, S, S, S]], [n]))
      expect(m[0].to).toBe(LUDO_HOME_START + n - 1)
    }
  })

  it('exact: step k climbs only with the roll k+1', () => {
    const at = (step: number, v: number) => movesOf(moveState([[LUDO_HOME_START + step - 1, S, S, S], [S, S, S, S]], [v]))
    expect(at(3, 4)[0].to).toBe(LUDO_HOME_START + 3)
    expect(at(3, 1)).toHaveLength(0)
    expect(at(3, 2)).toHaveLength(0)
    expect(at(3, 5)).toHaveLength(0)
    expect(at(1, 2)[0].to).toBe(LUDO_HOME_START + 1)
    expect(at(6, 1)).toHaveLength(0) // step 6 is the end
  })

  it('exact: an own horse already on the step blocks it', () => {
    const st = moveState([[LUDO_GATE, LUDO_HOME_START + 2, S, S], [S, S, S, S]], [3])
    expect(forHorse(movesOf(st), 0)).toHaveLength(0)
  })

  it('free: climbs by the roll, up to step 6, also straight from the track', () => {
    const o = { home: 'free' }
    const at = (h: number, v: number) => movesOf(moveState([[h, S, S, S], [S, S, S, S]], [v], o), o)
    expect(at(LUDO_HOME_START + 2, 2)[0].to).toBe(LUDO_HOME_START + 4)
    expect(at(LUDO_HOME_START + 2, 4)).toHaveLength(0) // would pass step 6
    expect(at(50, 6)[0].to).toBe(LUDO_HOME_START)
    expect(at(LUDO_HOME_START + 5, 1)).toHaveLength(0)
  })
})

describe('reverse', () => {
  // seat 2 progress 36 = square 8; seat 0 horse at 10, die 2 lands on 8
  const board = () => [[10, S, S, S], [36, S, S, S]]
  const back = (m: LudoMove[]) => m.filter((x) => x.dir === -1)

  it('off: no backwards moves', () => {
    expect(back(movesOf(moveState(board(), [2])))).toHaveLength(0)
  })

  it('capture: only backwards moves that capture', () => {
    const o = { reverse: 'capture' }
    const m = back(movesOf(moveState(board(), [2], o), o))
    expect(m).toHaveLength(1)
    expect(m[0]).toMatchObject({ to: 8, dir: -1, capture: [{ seatIdx: 1, horse: 0 }] })
    expect(back(movesOf(moveState(board(), [3], o), o))).toHaveLength(0)
  })

  it('any: backwards moves without a capture', () => {
    const o = { reverse: 'any' }
    expect(back(movesOf(moveState(board(), [1], o), o))).toHaveLength(1)
  })

  it('never behind the own start square, never from the stable or the home column', () => {
    const o = { reverse: 'any' }
    expect(back(movesOf(moveState([[2, S, S, S], [S, S, S, S]], [3], o), o))).toHaveLength(0)
    expect(back(movesOf(moveState([[LUDO_HOME_START + 1, S, S, S], [S, S, S, S]], [1], o), o))).toHaveLength(0)
    expect(back(movesOf(moveState([[0, S, S, S], [S, S, S, S]], [1], o), o))).toHaveLength(0)
  })

  it('a backward move is applied and an explicit dir is required to choose it', () => {
    const o = { reverse: 'any' }
    const s = settings(o)
    const st = moveState([[10, S, S, S], [S, S, S, S]], [3], o)
    expect(ok(st, s, { type: 'move', horse: 0 }).seats[0].horses[0]).toBe(13)
    expect(ok(st, s, { type: 'move', horse: 0, dir: -1 }).seats[0].horses[0]).toBe(7)
  })
})

describe('two dice', () => {
  const o = { dice: '2' }
  const s = settings(o)

  it('rolls two dice, each its own move', () => {
    const st = start(['a', 'b'], o)
    st.seats[0].horses = [10, 20, S, S]
    const rolled = ok(st, s, { type: 'roll' }, dice(2, 3))
    expect(rolled.dice).toEqual([{ value: 2, used: false }, { value: 3, used: false }])
    expect(rolled.phase).toBe('move')
    const m = listLegalMoves(rolled, s)
    expect(m.filter((x) => x.die === 0 && x.horse === 0)[0].to).toBe(12)
    expect(m.filter((x) => x.die === 1 && x.horse === 0)[0].to).toBe(13)
  })

  it('the die can be chosen; the turn passes when both are played', () => {
    const st = moveState([[10, 20, S, S], [S, S, S, S]], [2, 3], o)
    let next = ok(st, s, { type: 'move', horse: 0, die: 1 })
    expect(next.seats[0].horses[0]).toBe(13)
    expect(next.dice.map((d) => d.used)).toEqual([false, true])
    expect(next.turn).toBe(0)
    next = ok(next, s, { type: 'move', horse: 1, die: 0 })
    expect(next.seats[0].horses).toEqual([13, 22, S, S])
    expect(next.turn).toBe(1)
    expect(next.phase).toBe('roll')
  })

  it('rejects a used die and a die index with no matching move', () => {
    const st = moveState([[10, S, S, S], [S, S, S, S]], [2, 3], o)
    const next = ok(st, s, { type: 'move', horse: 0, die: 0 })
    expect(act(next, s, { type: 'move', horse: 0, die: 0 })).toEqual({ ok: false, error: 'illegal_move' })
    expect(act(st, s, { type: 'move', horse: 1, die: 0 })).toEqual({ ok: false, error: 'illegal_move' })
  })

  it('the remaining die is forfeited when it has no move', () => {
    const st = moveState([[LUDO_HOME_START + 2, S, S, S], [S, S, S, S]], [4, 1], o)
    const next = ok(st, s, { type: 'move', horse: 0 })
    expect(next.turn).toBe(1) // the 1 cannot move anything (step 4 needs a 5)
    expect(next.seats[0].horses).toEqual([LUDO_HOME_START + 3, S, S, S])
  })

  it('a double rolls again, a non-double does not', () => {
    expect(earnsExtraTurn(s, [3, 3])).toBe(true)
    expect(earnsExtraTurn(s, [3, 4])).toBe(false)
    expect(earnsExtraTurn(s, [6, 3])).toBe(false)
    const st = moveState([[S, S, S, S], [S, S, S, S]], [2, 2], o)
    const rolled = ok(start(['a', 'b'], o), s, { type: 'roll' }, dice(2, 2))
    expect(rolled.turn).toBe(0)
    expect(rolled.extraTurns).toBe(1)
    expect(rolled.phase).toBe('roll')
    expect(st.phase).toBe('move')
  })
})

describe('extra turns', () => {
  const s = settings()
  it('a 6 with one die rolls again (even with no move) and logs it', () => {
    const rolled = ok(start(), s, { type: 'roll' }, dice(6))
    // all horses in the stable: the 6 brings one out first
    expect(rolled.phase).toBe('move')
    const next = ok(rolled, s, { type: 'move', horse: 0 })
    expect(next.turn).toBe(0)
    expect(next.phase).toBe('roll')
    expect(next.extraTurns).toBe(1)
    expect(next.log.some((e) => e.type === 'extra')).toBe(true)
  })

  it('a non-6 passes the turn', () => {
    const next = ok(start(), s, { type: 'roll' }, dice(3))
    expect(next.turn).toBe(1)
    expect(next.log.some((e) => e.type === 'pass' && e.reason === 'no_move')).toBe(true)
  })

  it('caps the streak: after MAX extra rolls a further 6 loses the turn', () => {
    const s = settings({ jump: true })
    let st = start(['a', 'b'], { jump: true })
    st.seats[0].horses = [10, 20, 30, 40]
    for (let i = 0; i < LUDO_MAX_EXTRA_TURNS; i++) {
      st = ok(st, s, { type: 'roll' }, dice(6))
      st = ok(st, s, { type: 'move', horse: 0 })
      expect(st.turn).toBe(0)
      expect(st.extraTurns).toBe(i + 1)
    }
    st = ok(st, s, { type: 'roll' }, dice(6))
    st = ok(st, s, { type: 'move', horse: 0 })
    expect(st.turn).toBe(1)
    expect(st.extraTurns).toBe(0)
    expect(st.log.some((e) => e.type === 'pass' && e.reason === 'extra_cap')).toBe(true)
  })
})

describe('winning and scoring', () => {
  const s = settings()
  it('hasWon needs all four horses on steps 3..6', () => {
    expect(hasWon([58, 59, 60, 61])).toBe(true)
    expect(hasWon([57, 59, 60, 61])).toBe(false)
    expect(hasWon([58, 59, 60])).toBe(false)
    expect(hasWon([58, 58, 58, 58])).toBe(true)
  })

  it('the move that completes steps 3..6 ends the game at once with a winner', () => {
    const st = moveState([[LUDO_HOME_START + 1, 59, 60, 61], [10, S, S, S]], [3])
    // horse 0 at step 2 climbs to step 3 with a 3: all four horses are now on steps 3..6
    const next = ok(st, s, { type: 'move', horse: 0 })
    expect(next).toMatchObject({ phase: 'over', winner: 'a', reason: 'finished', deadline: null })
    expect(next.log.some((e) => e.type === 'win')).toBe(true)
    expect(act(next, s, { type: 'roll' })).toEqual({ ok: false, error: 'game_over' })
  })

  it('score: home steps first, track progress second', () => {
    expect(scoreOf([61, 57, 10, S])).toEqual({ home: 8, track: 10 })
    expect(scoreOf([S, S, S, S])).toEqual({ home: 0, track: 0 })
  })

  it('ranks by điểm chuồng then điểm đường, ties share a placement, winner first', () => {
    const st = start(['a', 'b', 'c', 'd'])
    st.seats[0].horses = [56, S, S, S] // home 1
    st.seats[1].horses = [10, 20, S, S] // home 0, track 30
    st.seats[2].horses = [5, 25, S, S] // home 0, track 30
    st.seats[3].horses = [61, 61 - 1, S, S] // home 11
    const r = rankLudo(st)
    expect(r.map((x) => [x.username, x.placement])).toEqual([['d', 1], ['a', 2], ['b', 3], ['c', 3]])
    st.winner = 'a'
    expect(rankLudo(st).map((x) => [x.username, x.placement, x.winner])).toEqual([
      ['a', 1, true], ['d', 2, false], ['b', 3, false], ['c', 3, false],
    ])
  })

  it('eliminated players rank after the active ones', () => {
    const st = start(['a', 'b', 'c'])
    st.seats[0].horses = [61, 61, S, S]
    st.seats[0].eliminated = true
    st.seats[1].horses = [3, S, S, S]
    st.seats[2].horses = [S, S, S, S]
    expect(rankLudo(st).map((x) => [x.username, x.placement, x.eliminated])).toEqual([
      ['b', 1, false], ['c', 2, false], ['a', 3, true],
    ])
  })
})

describe('action validation', () => {
  const s = settings()
  it('parses only exact known shapes', () => {
    expect(parseLudoAction({ type: 'roll' })).toEqual({ type: 'roll' })
    expect(parseLudoAction({ type: 'roll', dice: 6 })).toBeNull()
    expect(parseLudoAction({ type: 'move', horse: 2 })).toEqual({ type: 'move', horse: 2 })
    expect(parseLudoAction({ type: 'move', horse: 2, die: 1, dir: -1 })).toEqual({ type: 'move', horse: 2, die: 1, dir: -1 })
    for (const bad of [
      null, undefined, 'roll', 5, [], {}, { type: 'fly' }, { type: 'move' }, { type: 'move', horse: 4 },
      { type: 'move', horse: -1 }, { type: 'move', horse: 1.5 }, { type: 'move', horse: '1' },
      { type: 'move', horse: 0, die: 2 }, { type: 'move', horse: 0, die: '0' }, { type: 'move', horse: 0, dir: 0 },
      { type: 'move', horse: 0, dir: 2 }, { type: 'move', horse: 0, extra: 1 }, { type: 'move', horse: 0, die: null },
    ]) expect(parseLudoAction(bad)).toBeNull()
  })

  it('refuses out-of-turn, wrong-phase, malformed and illegal actions', () => {
    const st = start()
    expect(applyLudoAction(st, s, 'b', { type: 'roll' }, NOW)).toEqual({ ok: false, error: 'not_your_turn' })
    expect(act(st, s, { type: 'move', horse: 0 })).toEqual({ ok: false, error: 'wrong_phase' })
    expect(act(st, s, { type: 'fly' } as unknown as LudoAction)).toEqual({ ok: false, error: 'invalid_action' })
    const mv = moveState([[S, S, S, S], [S, S, S, S]], [6])
    expect(act(mv, s, { type: 'roll' })).toEqual({ ok: false, error: 'wrong_phase' })
    const bad = moveState([[10, S, S, S], [S, S, S, S]], [3])
    expect(act(bad, s, { type: 'move', horse: 1 })).toEqual({ ok: false, error: 'illegal_move' })
    expect(act(bad, s, { type: 'move', horse: 0, dir: -1 })).toEqual({ ok: false, error: 'illegal_move' })
  })

  it('does not mutate the input state and increments moveCount', () => {
    const st = start()
    const copy = structuredClone(st)
    const next = ok(st, s, { type: 'roll' }, dice(3))
    expect(st).toEqual(copy)
    expect(next.moveCount).toBe(1)
  })

  it('uses a fair die from the rng: every face maps 1..6', () => {
    const seen = new Set<number>()
    for (let v = 1; v <= 6; v++) {
      const st = ok(start(), s, { type: 'roll' }, dice(v))
      const roll = st.log.find((e) => e.type === 'roll')
      if (roll?.type === 'roll') seen.add(roll.values[0])
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6])
    const edge = ok(start(), s, { type: 'roll' }, () => 0.999999999)
    expect(edge.dice[0].value).toBe(6)
  })
})

describe('timeouts, elimination and drops', () => {
  const s = settings()
  it('does nothing before the deadline', () => {
    const st = start()
    expect(advanceLudoOnTimeout(st, s, NOW + 1000, dice(3))).toBe(st)
    expect(advanceLudoOnTimeout({ ...st, phase: 'over', deadline: null }, s, NOW + 1e9)).toMatchObject({ phase: 'over' })
  })

  it('plays a whole roll for an idle player and counts the timeout', () => {
    const st = start()
    st.seats[0].horses = [10, S, S, S]
    const next = advanceLudoOnTimeout(st, s, NOW + 46_000, dice(3))
    expect(next.seats[0].horses[0]).toBe(13)
    expect(next.seats[0].timeouts).toBe(1)
    expect(next.turn).toBe(1)
    expect(next.log.some((e) => e.type === 'pass' && e.reason === 'timeout')).toBe(true)
    expect(next.moveCount).toBe(st.moveCount + 1)
  })

  it('auto-plays both dice and stops at an extra roll', () => {
    const o = { dice: '2' }
    const st = start(['a', 'b'], o)
    st.seats[0].horses = [10, 20, S, S]
    const next = advanceLudoOnTimeout(st, settings(o), NOW + 46_000, dice(2, 3))
    expect(next.dice.every((d) => d.used)).toBe(true)
    expect(next.turn).toBe(1)
    const dbl = advanceLudoOnTimeout(st, settings(o), NOW + 46_000, dice(4, 4))
    expect(dbl.turn).toBe(0)
    expect(dbl.phase).toBe('roll')
  })

  it('auto-play prefers a capture over advancing', () => {
    const st = moveState([[3, 20, S, S], [33, S, S, S]], [2])
    const next = advanceLudoOnTimeout(st, s, NOW + 46_000)
    expect(next.seats[1].horses[0]).toBe(S)
    expect(next.seats[0].horses).toEqual([5, 20, S, S])
  })

  it('eliminates at the third consecutive timeout without playing', () => {
    let st = start(['a', 'b', 'c'])
    st.seats[0].timeouts = 2
    st = advanceLudoOnTimeout(st, s, NOW + 46_000, dice(3))
    expect(st.seats[0]).toMatchObject({ eliminated: true, timeouts: 3 })
    expect(st.turn).toBe(1)
    expect(st.phase).toBe('roll')
    expect(st.log.some((e) => e.type === 'dropped' && e.user === 'a')).toBe(true)
  })

  it('a real action resets the timeout count', () => {
    const st = start()
    st.seats[0].timeouts = 2
    expect(ok(st, s, { type: 'roll' }, dice(3)).seats[0].timeouts).toBe(0)
  })

  it('the game ends when a timeout leaves one active player', () => {
    const st = start(['a', 'b'])
    st.seats[0].timeouts = 2
    const next = advanceLudoOnTimeout(st, s, NOW + 46_000)
    expect(next).toMatchObject({ phase: 'over', reason: 'last_player', winner: null })
    expect(rankLudo(next).map((r) => [r.username, r.placement])).toEqual([['b', 1], ['a', 2]])
  })

  it('drops a departed player: passes the turn if it was theirs, ends with one left', () => {
    const three = start(['a', 'b', 'c'])
    const off = dropLudoPlayer(three, s, 'b', NOW)
    expect(off.turn).toBe(0)
    expect(off.seats[1].eliminated).toBe(true)
    const mine = dropLudoPlayer(three, s, 'a', NOW)
    expect(mine.turn).toBe(1)
    expect(dropLudoPlayer(three, s, 'zed', NOW)).toBe(three)
    expect(dropLudoPlayer(mine, s, 'a', NOW)).toBe(mine)
    const two = dropLudoPlayer(start(['a', 'b']), s, 'b', NOW)
    expect(two).toMatchObject({ phase: 'over', reason: 'last_player' })
    expect(dropLudoPlayer(two, s, 'a', NOW)).toBe(two)
  })

  it('skips eliminated players when the turn passes', () => {
    const st = start(['a', 'b', 'c'])
    st.seats[1].eliminated = true
    const next = ok(st, s, { type: 'roll' }, dice(3))
    expect(next.turn).toBe(2)
  })
})

describe('state guard', () => {
  it('rejects malformed stored states', () => {
    const st = start()
    expect(isLudoState(st)).toBe(true)
    expect(isLudoState(null)).toBe(false)
    expect(isLudoState({ ...st, version: 1 })).toBe(false)
    expect(isLudoState({ ...st, phase: 'x' })).toBe(false)
    expect(isLudoState({ ...st, turn: 5 })).toBe(false)
    expect(isLudoState({ ...st, dice: [{ value: 7, used: false }] })).toBe(false)
    expect(isLudoState({ ...st, seats: [{ ...st.seats[0], horses: [0, 0, 0, 62] }] })).toBe(false)
    expect(isLudoState({ ...st, seats: [{ ...st.seats[0], horses: [0, 0] }] })).toBe(false)
    expect(isLudoState({ ...st, reason: 'x' })).toBe(false)
    expect(LUDO_LAST).toBe(61)
  })
})

describe('allowPass setting', () => {
  const o = { allowPass: true }
  const s = settings(o)

  it('defaults to false and stays total for old or invalid stored values', () => {
    expect(settings().allowPass).toBe(false)
    expect(settings({ allowPass: 'yes' }).allowPass).toBe(false)
    expect(settings({ allowPass: true }).allowPass).toBe(true)
  })

  it('parses the pass action strictly', () => {
    expect(parseLudoAction({ type: 'pass' })).toEqual({ type: 'pass' })
    expect(parseLudoAction({ type: 'pass', horse: 0 })).toBeNull()
  })

  it('refuses a pass when the setting is off', () => {
    const st = moveState([[10, S, S, S], [S, S, S, S]], [3])
    expect(act(st, settings(), { type: 'pass' })).toEqual({ ok: false, error: 'illegal_move' })
  })

  it('refuses a pass out of turn or in the roll phase', () => {
    const st = moveState([[10, S, S, S], [S, S, S, S]], [3], o)
    expect(applyLudoAction(st, s, 'b', { type: 'pass' }, NOW)).toEqual({ ok: false, error: 'not_your_turn' })
    expect(act(start(['a', 'b'], o), s, { type: 'pass' })).toEqual({ ok: false, error: 'wrong_phase' })
  })

  it('lets the player skip a roll that has a legal move, passing the turn', () => {
    const st = moveState([[10, S, S, S], [S, S, S, S]], [3], o)
    expect(listLegalMoves(st, s).length).toBeGreaterThan(0)
    const next = ok(st, s, { type: 'pass' })
    expect(next.seats[0].horses).toEqual([10, S, S, S])
    expect(next.turn).toBe(1)
    expect(next.phase).toBe('roll')
    expect(next.log[next.log.length - 1]).toEqual({ type: 'pass', user: 'a', reason: 'skip' })
    expect(next.moveCount).toBe(st.moveCount + 1)
  })

  it('forfeits the remaining dice of a two-dice roll', () => {
    const st = moveState([[10, S, S, S], [S, S, S, S]], [2, 3], { ...o, dice: '2' })
    const half = ok(st, settings({ ...o, dice: '2' }), { type: 'move', horse: 0, die: 0 })
    expect(half.phase).toBe('move')
    const next = ok(half, settings({ ...o, dice: '2' }), { type: 'pass' })
    expect(next.turn).toBe(1)
    expect(next.seats[0].horses).toEqual([12, S, S, S])
  })

  it('ends the turn outright after a 6: no bonus roll for a voluntary pass', () => {
    const st = moveState([[10, S, S, S], [S, S, S, S]], [6], o)
    const next = ok(st, s, { type: 'pass' })
    expect(next.turn).toBe(1)
    expect(next.phase).toBe('roll')
    expect(next.extraTurns).toBe(0)
    expect(next.log.map((e) => e.type)).toEqual(['pass'])
  })

  it('ends the turn outright after a double with two dice', () => {
    const two = { ...o, dice: '2' }
    const st = moveState([[10, S, S, S], [S, S, S, S]], [3, 3], two)
    const next = ok(st, settings(two), { type: 'pass' })
    expect(next.turn).toBe(1)
    expect(next.extraTurns).toBe(0)
  })

  it('timeout still moves instead of passing', () => {
    const st = moveState([[10, S, S, S], [S, S, S, S]], [3], o)
    st.deadline = NOW - 1
    const next = advanceLudoOnTimeout(st, s, NOW, dice(1))
    expect(next.seats[0].horses[0]).not.toBe(10)
  })
})

describe('startWithHorse setting', () => {
  it('defaults to false', () => {
    expect(settings().startWithHorse).toBe(false)
    expect(settings({ startWithHorse: 1 }).startWithHorse).toBe(false)
  })

  it('places one horse on each start square, the rest in the stable', () => {
    for (const names of [['a', 'b'], ['a', 'b', 'c', 'd']]) {
      const st = start(names, { startWithHorse: true })
      expect(st.seats.every((x) => x.horses.join() === [0, S, S, S].join())).toBe(true)
      expect(isLudoState(st)).toBe(true)
    }
  })

  it('leaves the stable full when off', () => {
    expect(start(['a', 'b']).seats.every((x) => x.horses.every((h) => h === S))).toBe(true)
  })

  it('lets that horse move on the first roll and blocks a second exit', () => {
    const st = start(['a', 'b'], { startWithHorse: true })
    const rolled = ok(st, settings({ startWithHorse: true }), { type: 'roll' }, dice(6))
    const moves = listLegalMoves(rolled, settings({ startWithHorse: true }))
    expect(moves.some((m) => m.horse === 0 && m.to === 6)).toBe(true)
    expect(moves.some((m) => m.from === S)).toBe(false)
  })

  it('captures an opponent that lands on the gate square', () => {
    const o = { startWithHorse: true }
    const st = moveState([[S, S, S, S], [0, S, S, S]], [6], o, ['a', 'b'], 0)
    st.seats[0].horses = [26, S, S, S]
    st.dice = [{ value: 2, used: false }]
    const m = listLegalMoves(st, settings(o)).find((x) => x.horse === 0)
    expect(m?.capture).toEqual([{ seatIdx: 1, horse: 0 }])
  })
})
