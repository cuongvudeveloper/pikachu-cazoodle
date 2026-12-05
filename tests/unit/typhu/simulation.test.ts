// Random full games: every step must keep the state valid and the bank's supply consistent.
import { describe, expect, it } from 'vitest'
import { BUYABLE } from '../../../src/shared/games/typhu/board'
import { actorOf, advanceTyphuOnTimeout, applyTyphuAction, canBuild, canMortgage, canSell, createTyphuState, findPlayer, isTyphuState, ownedBy } from '../../../src/shared/games/typhu/engine'
import { parseTyphuSettings } from '../../../src/shared/games/typhu/settings'
import { TYPHU_HOTEL, TYPHU_HOTELS, TYPHU_HOUSES, type TyphuAction, type TyphuState } from '../../../src/shared/games/typhu/types'

function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function pickAction(state: TyphuState, actor: string, r: () => number): TyphuAction {
  const me = findPlayer(state, actor)!
  const mine = ownedBy(state, actor)
  switch (state.phase) {
    case 'roll':
      if (me.inJail && me.cash >= 50 && r() < 0.3) return { type: 'payJail' }
      return { type: 'roll' }
    case 'buy':
      return r() < 0.75 ? { type: 'buy' } : { type: 'decline' }
    case 'auction': {
      const high = state.auction!.high
      return r() < 0.5 && me.cash > high + 10 ? { type: 'bid', amount: high + 1 + Math.floor(r() * 30) } : { type: 'pass' }
    }
    case 'debt': {
      if (me.cash >= state.debts[0].amount) return { type: 'pay' }
      const sell = mine.find((sq) => canSell(state, actor, sq))
      if (sell !== undefined) return { type: 'sell', square: sell }
      const mort = mine.find((sq) => canMortgage(state, actor, sq))
      if (mort !== undefined) return { type: 'mortgage', square: mort }
      return { type: 'bankrupt' }
    }
    case 'trade':
      return r() < 0.5 ? { type: 'accept' } : { type: 'reject' }
    default: {
      const build = mine.find((sq) => canBuild(state, actor, sq))
      if (build !== undefined && r() < 0.8) return { type: 'build', square: build }
      const other = state.players.find((p) => p.username !== actor && !p.bankrupt)
      const free = mine.filter((sq) => (state.deeds[sq]?.houses ?? 0) === 0)
      if (other && free.length > 0 && r() < 0.05) {
        return { type: 'offer', to: other.username, give: { cash: 0, squares: [free[0]], jailCards: 0 }, take: { cash: Math.min(other.cash, 50), squares: [], jailCards: 0 } }
      }
      return { type: 'end' }
    }
  }
}

/** Returns a description of the first broken invariant, or null. Plain checks: this runs every step. */
function brokenInvariant(state: TyphuState): string | null {
  if (!isTyphuState(state)) return 'invalid state'
  let houses = 0
  let hotels = 0
  for (const sq of BUYABLE) {
    const d = state.deeds[sq]!
    if (d.houses === TYPHU_HOTEL) hotels++
    else houses += d.houses
    if (d.owner !== null && findPlayer(state, d.owner)?.bankrupt !== false) return `square ${sq} owned by a bankrupt player`
  }
  if (state.housesLeft + houses !== TYPHU_HOUSES) return 'house supply'
  if (state.hotelsLeft + hotels !== TYPHU_HOTELS) return 'hotel supply'
  const poor = state.players.find((p) => p.cash < 0)
  if (poor) return `${poor.username} has negative cash after ${JSON.stringify(state.log.slice(-4))}`
  return null
}

describe('random games', () => {
  for (const players of [2, 4, 6]) {
    it(`${players} players: 15 games stay consistent`, () => {
      for (let g = 0; g < 15; g++) {
        const rng = seeded(g * 7919 + players)
        const settings = parseTyphuSettings({ freeParking: g % 2 === 0, auctions: g % 3 !== 0 })
        const names = Array.from({ length: players }, (_, i) => `p${i}`)
        let state = createTyphuState(settings, names, 0, rng)
        let now = 0
        for (let step = 0; step < 2500 && state.phase !== 'over'; step++) {
          now += 1000
          const actor = actorOf(state)!
          if (rng() < 0.01) {
            state = advanceTyphuOnTimeout(state, settings, now + 10 ** 7, rng)
          } else {
            const res = applyTyphuAction(state, settings, actor, pickAction(state, actor, rng), now, rng)
            if (res.ok) state = res.state
            else state = advanceTyphuOnTimeout(state, settings, now + 10 ** 7, rng)
          }
          const broken = brokenInvariant(state)
          if (broken) expect.fail(`game ${g} step ${step}: ${broken}`)
        }
      }
    }, 60_000)
  }
})
