import { describe, expect, it } from 'vitest'
import { createLudoState } from '../../src/shared/games/ludo/engine'
import { parseLudoSettings } from '../../src/shared/games/ludo/settings'
import type { LudoEvent, LudoState } from '../../src/shared/games/ludo/types'
import { initialPlayback, playbackReducer, stagesFor, transitionMs } from '../../src/web/games/ludo/playback'

const base = createLudoState(parseLudoSettings({}), ['user1', 'user2'], 0, () => 0)

function at(moveCount: number, horses0: number[], log: LudoEvent[], over: Partial<LudoState> = {}): LudoState {
  return { ...base, seats: base.seats.map((s, i) => (i === 0 ? { ...s, horses: horses0 } : s)), log, moveCount, ...over }
}

const OPTS = { reduced: false, diceMs: 1000, kickMs: 600 }
const roll: LudoEvent = { type: 'roll', user: 'user1', values: [3] }
const move: LudoEvent = { type: 'move', user: 'user1', horse: 0, from: 10, to: 13, dir: 1 }

describe('Ludo playback', () => {
  it('times a roll by the dice and a move by the walk', () => {
    const a = at(1, [10, -1, -1, -1], [])
    expect(transitionMs(a, at(2, [10, -1, -1, -1], [roll]), OPTS)).toBe(1000)
    expect(transitionMs(at(2, [10, -1, -1, -1], [roll]), at(3, [13, -1, -1, -1], [roll, move]), OPTS)).toBeGreaterThanOrEqual(450)
    expect(transitionMs(a, at(2, [13, -1, -1, -1], [roll]), { ...OPTS, reduced: true })).toBe(0)
  })

  it('splits a roll + move snapshot into a dice stage then the move', () => {
    const prev = at(1, [10, -1, -1, -1], [])
    const next = at(3, [13, -1, -1, -1], [roll, move], { phase: 'roll', turn: 1 })
    const stages = stagesFor(prev, next)
    expect(stages).toHaveLength(2)
    expect(stages[0].seats[0].horses[0]).toBe(10)
    expect(stages[0].log).toEqual([roll])
    expect(stages[0].turn).toBe(0)
    expect(stages[0].moveCount).toBeLessThan(next.moveCount)
    expect(stages[1]).toBe(next)
  })

  it('queues newer snapshots while one is animating and plays them in order', () => {
    const msFor = () => 100
    const s1 = at(1, [10, -1, -1, -1], [])
    const s2 = at(2, [10, -1, -1, -1], [roll])
    const s3 = at(3, [13, -1, -1, -1], [roll, move])
    let pb = playbackReducer(initialPlayback(s1), { type: 'push', state: s2, msFor })
    expect(pb.shown).toBe(s2)
    expect(pb.idle).toBe(false)
    pb = playbackReducer(pb, { type: 'push', state: s3, msFor })
    expect(pb.shown).toBe(s2)
    expect(pb.queue).toEqual([s3])
    pb = playbackReducer(pb, { type: 'done', seq: pb.seq, msFor })
    expect(pb.shown).toBe(s3)
    pb = playbackReducer(pb, { type: 'done', seq: pb.seq, msFor })
    expect(pb.idle).toBe(true)
    // Older snapshots are ignored.
    expect(playbackReducer(pb, { type: 'push', state: s1, msFor })).toBe(pb)
  })
})
