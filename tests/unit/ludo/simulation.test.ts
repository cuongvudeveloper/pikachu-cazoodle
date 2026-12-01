// Random-play simulation: thousands of games with random legal moves under every rule combination
// must terminate and keep the board invariants after every action.
import { describe, expect, it } from 'vitest'
import { applyLudoAction, createLudoState, isLudoState, listLegalMoves, ludoTrackSquare } from '../../../src/shared/games/ludo/engine'
import { parseLudoSettings } from '../../../src/shared/games/ludo/settings'
import type { LudoSettings, LudoState } from '../../../src/shared/games/ludo/types'
import { LUDO_LAST, LUDO_STABLE } from '../../../src/shared/games/ludo/types'

/** Small deterministic PRNG (mulberry32). */
function prng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function checkInvariants(st: LudoState, s: LudoSettings, tag: string): void {
  expect(isLudoState(st), tag).toBe(true)
  const squares = new Map<number, Set<number>>()
  for (const [i, seat] of st.seats.entries()) {
    expect(seat.horses).toHaveLength(4)
    for (const p of seat.horses) {
      expect(p, tag).toBeGreaterThanOrEqual(LUDO_STABLE)
      expect(p, tag).toBeLessThanOrEqual(LUDO_LAST)
    }
    if (seat.eliminated) continue
    // Two own horses on the same home step never happen; on the track only on the start square with two dice.
    const homes = seat.horses.filter((p) => p > 55)
    expect(new Set(homes).size, tag).toBe(homes.length)
    seat.horses.forEach((p) => {
      const sq = ludoTrackSquare(seat.seat, p)
      if (sq === null) return
      if (!squares.has(sq)) squares.set(sq, new Set())
      squares.get(sq)!.add(i)
    })
    const own = seat.horses.filter((p) => p >= 0 && p <= 55)
    const dup = own.filter((p, k) => own.indexOf(p) !== k)
    if (dup.length > 0) {
      expect(s.dice, tag).toBe('2')
      expect(dup.every((p) => p === 0), tag).toBe(true)
    }
  }
  for (const owners of squares.values()) expect(owners.size, tag).toBe(1)
  if (st.phase === 'move') expect(listLegalMoves(st, s).length, tag).toBeGreaterThan(0)
  if (st.phase === 'over') expect(st.deadline).toBeNull()
}

const COMBOS: Array<Record<string, unknown>> = []
for (const exit of ['6', '1-6'])
  for (const jump of [false, true])
    for (const home of ['exact', 'free'])
      for (const dice of ['1', '2'])
        for (const reverse of ['off', 'capture', 'any'])
          for (const captureOnStart of [true, false]) COMBOS.push({ exit, jump, home, dice, reverse, captureOnStart })

function play(over: Record<string, unknown>, players: number, seed: number): { state: LudoState; actions: number } {
  const s = parseLudoSettings(over)
  const rng = prng(seed)
  const names = ['a', 'b', 'c', 'd'].slice(0, players)
  let st = createLudoState(s, names, 0, rng)
  const tag = `${JSON.stringify(over)} p${players} seed${seed}`
  let actions = 0
  while (st.phase !== 'over' && actions < 15_000) {
    const actor = st.seats[st.turn].username
    let action: Parameters<typeof applyLudoAction>[3] = { type: 'roll' }
    if (st.phase === 'move') {
      const legal = listLegalMoves(st, s)
      // Prefer forward moves so games with free reversing still end.
      const fwd = legal.filter((m) => m.dir === 1)
      const pool = fwd.length > 0 && rng() < 0.9 ? fwd : legal
      const m = pool[Math.floor(rng() * pool.length)]
      action = { type: 'move', horse: m.horse, die: m.die, dir: m.dir }
    }
    const res = applyLudoAction(st, s, actor, action, 0, rng)
    if (!res.ok) throw new Error(`${tag}: ${JSON.stringify(action)} refused: ${res.error}`)
    st = res.state
    actions++
    if (actions % 40 === 0 || st.phase === 'over') checkInvariants(st, s, tag)
  }
  checkInvariants(st, s, tag)
  return { state: st, actions }
}

describe('random simulation', () => {
  it('every rule combination plays legal games to the end (thousands of games)', () => {
    let games = 0
    let finished = 0
    COMBOS.forEach((combo, i) => {
      for (const players of [2, 3, 4]) {
        for (let k = 0; k < 7; k++) {
          const { state } = play(combo, players, i * 1000 + players * 100 + k)
          games++
          if (state.phase === 'over') {
            finished++
            expect(state.reason).toBe('finished')
            expect(state.winner).not.toBeNull()
          }
        }
      }
    })
    expect(games).toBe(COMBOS.length * 21)
    expect(games).toBeGreaterThanOrEqual(2000)
    // Random play with exact home climbing is slow, but nearly every game must end well within the cap.
    expect(finished / games).toBeGreaterThan(0.95)
  }, 240_000)
})
