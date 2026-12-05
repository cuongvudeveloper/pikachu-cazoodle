import { describe, expect, it } from 'vitest'
import { priceOf, transferInterest } from '../../../src/shared/games/typhu/board'
import {
  actorOf,
  advanceTyphuOnTimeout,
  applyTyphuAction,
  canBuild,
  createTyphuState,
  dropTyphuPlayer,
  isTyphuState,
  netWorth,
  parseTyphuAction,
  rankTyphu,
  rentFor,
} from '../../../src/shared/games/typhu/engine'
import { parseTyphuSettings } from '../../../src/shared/games/typhu/settings'
import type { TyphuAction, TyphuState } from '../../../src/shared/games/typhu/types'

const NOW = 1_000_000
const settings = parseTyphuSettings({})
const noAuction = parseTyphuSettings({ auctions: false })

/** rng that yields the given die faces (1..6) in order, then 0. */
function dice(...faces: number[]): () => number {
  const q = faces.map((f) => (f - 1) / 6 + 0.01)
  return () => q.shift() ?? 0
}

function fresh(names = ['an', 'binh']): TyphuState {
  return createTyphuState(settings, names, NOW, () => 0)
}

function act(state: TyphuState, user: string, action: TyphuAction, rng: () => number = () => 0, s = settings): TyphuState {
  const res = applyTyphuAction(state, s, user, action, NOW, rng)
  if (!res.ok) throw new Error(`${action.type} by ${user}: ${res.error}`)
  return res.state
}

function own(state: TyphuState, user: string, squares: number[], houses = 0): void {
  for (const sq of squares) state.deeds[sq] = { owner: user, houses, mortgaged: false }
}

describe('setup', () => {
  it('starts everyone on Xuất phát with $1500 and validates', () => {
    const s = fresh(['a', 'b', 'c'])
    expect(s.players.map((p) => [p.cash, p.position])).toEqual([[1500, 0], [1500, 0], [1500, 0]])
    expect(s.phase).toBe('roll')
    expect(s.deeds.filter((d) => d !== null)).toHaveLength(28)
    expect(isTyphuState(s)).toBe(true)
    expect(isTyphuState({ ...s, v: 2 })).toBe(false)
    expect(() => createTyphuState(settings, ['a', 'b', 'c', 'd', 'e', 'f', 'g'], NOW)).toThrow()
  })
})

describe('turns and buying', () => {
  it('rolls, offers the lot, buys it and passes the turn', () => {
    let s = fresh()
    expect(applyTyphuAction(s, settings, 'binh', { type: 'roll' }, NOW).ok).toBe(false)
    s = act(s, 'an', { type: 'roll' }, dice(1, 2))
    expect(s.players[0].position).toBe(3)
    expect(s.phase).toBe('buy')
    expect(s.offer).toBe(3)
    s = act(s, 'an', { type: 'buy' })
    expect(s.deeds[3]?.owner).toBe('an')
    expect(s.players[0].cash).toBe(1500 - priceOf(3))
    expect(s.phase).toBe('done')
    s = act(s, 'an', { type: 'end' })
    expect(s.turn).toBe(1)
    expect(s.phase).toBe('roll')
  })

  it('a double rolls again and the third double goes to jail', () => {
    let s = fresh()
    s = act(s, 'an', { type: 'roll' }, dice(3, 3)) // square 6, unowned lot
    expect(s.phase).toBe('buy')
    s = act(s, 'an', { type: 'decline' }, () => 0, noAuction)
    expect(s.phase).toBe('roll')
    expect(s.turn).toBe(0)
    s.doubles = 2
    s = act(s, 'an', { type: 'roll' }, dice(2, 2))
    expect(s.players[0]).toMatchObject({ position: 10, inJail: true })
    expect(s.phase).toBe('done')
  })

  it('declining starts an auction won by the highest bid', () => {
    let s = fresh(['a', 'b', 'c'])
    s = act(s, 'a', { type: 'roll' }, dice(1, 2))
    s = act(s, 'a', { type: 'decline' })
    expect(s.phase).toBe('auction')
    expect(actorOf(s)).toBe('a')
    s = act(s, 'a', { type: 'bid', amount: 10 })
    expect(actorOf(s)).toBe('b')
    expect(applyTyphuAction(s, settings, 'b', { type: 'bid', amount: 10 }, NOW).ok).toBe(false)
    s = act(s, 'b', { type: 'bid', amount: 40 })
    s = act(s, 'c', { type: 'pass' })
    s = act(s, 'a', { type: 'pass' })
    expect(s.deeds[3]?.owner).toBe('b')
    expect(s.players[1].cash).toBe(1460)
    expect(s.phase).toBe('done')
    expect(s.turn).toBe(0)
  })

  it('without auctions a declined lot stays with the bank', () => {
    let s = fresh()
    s = act(s, 'an', { type: 'roll' }, dice(1, 2), noAuction)
    s = act(s, 'an', { type: 'decline' }, () => 0, noAuction)
    expect(s.deeds[3]?.owner).toBeNull()
    expect(s.phase).toBe('done')
  })
})

describe('rent', () => {
  it('doubles bare lots of a full group and follows the building table', () => {
    const s = fresh()
    own(s, 'binh', [1])
    expect(rentFor(s, 1, 7)).toBe(3)
    own(s, 'binh', [3])
    expect(rentFor(s, 1, 7)).toBe(6)
    s.deeds[1]!.houses = 2
    expect(rentFor(s, 1, 7)).toBe(45)
    s.deeds[1]!.houses = 0
    s.deeds[1]!.mortgaged = true
    expect(rentFor(s, 1, 7)).toBe(0)
  })

  it('stations scale with the count, utilities with the roll', () => {
    const s = fresh()
    own(s, 'binh', [5, 15, 25])
    expect(rentFor(s, 5, 7)).toBe(100)
    expect(rentFor(s, 5, 7, 'double')).toBe(200)
    own(s, 'binh', [12])
    expect(rentFor(s, 12, 7)).toBe(28)
    own(s, 'binh', [28])
    expect(rentFor(s, 12, 7)).toBe(70)
  })

  it('collects rent automatically on landing', () => {
    let s = fresh()
    own(s, 'binh', [1, 3])
    s = act(s, 'an', { type: 'roll' }, dice(1, 2))
    expect(s.players[0].cash).toBe(1500 - 10)
    expect(s.players[1].cash).toBe(1510)
    expect(s.phase).toBe('done')
  })
})

describe('building', () => {
  it('needs the full group and builds evenly within the supply', () => {
    let s = fresh()
    own(s, 'an', [1])
    expect(canBuild(s, 'an', 1)).toBe(false)
    own(s, 'an', [3])
    s = act(s, 'an', { type: 'build', square: 1 })
    expect(s.deeds[1]?.houses).toBe(1)
    expect(s.housesLeft).toBe(31)
    expect(applyTyphuAction(s, settings, 'an', { type: 'build', square: 1 }, NOW)).toEqual({ ok: false, error: 'illegal_move' })
    s = act(s, 'an', { type: 'build', square: 3 })
    expect(applyTyphuAction(s, settings, 'an', { type: 'mortgage', square: 1 }, NOW).ok).toBe(false)
    s = act(s, 'an', { type: 'sell', square: 3 })
    expect(s.deeds[3]?.houses).toBe(0)
    expect(s.players[0].cash).toBe(1500 - 100 + 25)
  })

  it('a hotel replaces four houses', () => {
    let s = fresh()
    own(s, 'an', [1, 3], 4)
    s.housesLeft = 32 - 8
    s = act(s, 'an', { type: 'build', square: 1 })
    expect(s.deeds[1]?.houses).toBe(5)
    expect(s.housesLeft).toBe(28)
    expect(s.hotelsLeft).toBe(11)
  })
})

describe('jail', () => {
  it('pays the fine after the third failed roll and moves', () => {
    let s = fresh()
    s.players[0] = { ...s.players[0], position: 10, inJail: true, jailRolls: 2 }
    s = act(s, 'an', { type: 'roll' }, dice(1, 2))
    expect(s.players[0]).toMatchObject({ inJail: false, position: 13 })
    expect(s.players[0].cash).toBe(1450)
  })

  it('a failed roll ends the turn; paying first lets the player roll normally', () => {
    let s = fresh()
    s.players[0] = { ...s.players[0], position: 10, inJail: true }
    const failed = act(s, 'an', { type: 'roll' }, dice(1, 2))
    expect(failed.players[0]).toMatchObject({ inJail: true, jailRolls: 1, position: 10 })
    expect(failed.phase).toBe('done')
    s = act(s, 'an', { type: 'payJail' })
    expect(s.players[0].inJail).toBe(false)
    expect(s.phase).toBe('roll')
  })
})

describe('debt and bankruptcy', () => {
  it('a player who cannot pay must raise money or hand everything to the creditor', () => {
    let s = fresh(['a', 'b', 'c'])
    own(s, 'b', [37, 39], 5)
    own(s, 'a', [1, 6])
    s.players[0].cash = 100
    s.players[0].position = 30
    s = act(s, 'a', { type: 'roll' }, dice(4, 5)) // 39, hotel rent 2000
    expect(s.phase).toBe('debt')
    expect(actorOf(s)).toBe('a')
    expect(applyTyphuAction(s, settings, 'a', { type: 'pay' }, NOW).ok).toBe(false)
    s = act(s, 'a', { type: 'mortgage', square: 1 })
    expect(s.players[0].cash).toBe(130)
    s = act(s, 'a', { type: 'bankrupt' })
    expect(s.players[0].bankrupt).toBe(true)
    expect(s.deeds[1]).toMatchObject({ owner: 'b', mortgaged: true })
    expect(s.deeds[6]?.owner).toBe('b')
    // b received a's cash and paid 10% interest on the mortgaged lot
    expect(s.players[1].cash).toBe(1500 + 130 - transferInterest(1))
    expect(s.turn).toBe(1)
    expect(s.phase).toBe('roll')
  })

  it('the last player standing wins', () => {
    let s = fresh()
    s = dropTyphuPlayer(s, settings, 'binh', NOW)
    expect(s.phase).toBe('over')
    expect(s.winner).toBe('an')
    expect(rankTyphu(s).map((r) => [r.username, r.placement])).toEqual([['an', 1], ['binh', 2]])
  })

  it('bankruptcy to the bank queues the property for auction', () => {
    let s = fresh(['a', 'b', 'c'])
    own(s, 'b', [1, 3])
    s = dropTyphuPlayer(s, settings, 'b', NOW)
    expect(s.deeds[1]?.owner).toBeNull()
    expect(s.phase).toBe('auction')
    expect(s.auction?.square).toBe(1)
  })
})

describe('trading', () => {
  it('offers, accepts and charges interest on a mortgaged lot', () => {
    let s = fresh()
    own(s, 'an', [5])
    s.deeds[5]!.mortgaged = true
    own(s, 'binh', [12])
    s = act(s, 'an', { type: 'offer', to: 'binh', give: { cash: 50, squares: [5], jailCards: 0 }, take: { cash: 0, squares: [12], jailCards: 0 } })
    expect(s.phase).toBe('trade')
    expect(actorOf(s)).toBe('binh')
    expect(applyTyphuAction(s, settings, 'an', { type: 'accept' }, NOW).ok).toBe(false)
    s = act(s, 'binh', { type: 'accept' })
    expect(s.deeds[5]?.owner).toBe('binh')
    expect(s.deeds[12]?.owner).toBe('an')
    expect(s.players[1].cash).toBe(1500 + 50 - transferInterest(5))
    expect(s.phase).toBe('roll')
  })

  it('refuses offers of lots in a built group and lets the proposer cancel', () => {
    let s = fresh()
    own(s, 'an', [1, 3], 1)
    expect(applyTyphuAction(s, settings, 'an', { type: 'offer', to: 'binh', give: { cash: 0, squares: [1], jailCards: 0 }, take: { cash: 10, squares: [], jailCards: 0 } }, NOW).ok).toBe(false)
    s = act(s, 'an', { type: 'offer', to: 'binh', give: { cash: 10, squares: [], jailCards: 0 }, take: { cash: 0, squares: [], jailCards: 0 } })
    s = act(s, 'an', { type: 'cancel' })
    expect(s.trade).toBeNull()
    expect(s.phase).toBe('roll')
  })

  it('lets both players haggle with counter-offers until one accepts', () => {
    let s = fresh()
    own(s, 'an', [5])
    own(s, 'binh', [12])
    s = act(s, 'an', { type: 'offer', to: 'binh', give: { cash: 0, squares: [5], jailCards: 0 }, take: { cash: 0, squares: [12], jailCards: 0 } })
    // only the player answering may counter
    expect(applyTyphuAction(s, settings, 'an', { type: 'counter', give: { cash: 0, squares: [5], jailCards: 0 }, take: { cash: 0, squares: [], jailCards: 0 } }, NOW).ok).toBe(false)
    // binh wants 100 on top
    s = act(s, 'binh', { type: 'counter', give: { cash: 0, squares: [12], jailCards: 0 }, take: { cash: 100, squares: [5], jailCards: 0 } })
    expect(s.trade).toEqual({ from: 'binh', to: 'an', give: { cash: 0, squares: [12], jailCards: 0 }, take: { cash: 100, squares: [5], jailCards: 0 } })
    expect(actorOf(s)).toBe('an')
    expect(s.log.at(-1)).toEqual({ type: 'counter', user: 'binh', to: 'an' })
    // an meets halfway, binh accepts
    s = act(s, 'an', { type: 'counter', give: { cash: 50, squares: [5], jailCards: 0 }, take: { cash: 0, squares: [12], jailCards: 0 } })
    expect(actorOf(s)).toBe('binh')
    s = act(s, 'binh', { type: 'accept' })
    expect(s.deeds[5]?.owner).toBe('binh')
    expect(s.deeds[12]?.owner).toBe('an')
    expect(s.players[0].cash).toBe(1450)
    expect(s.phase).toBe('roll')
  })

  it('refuses a counter-offer the other side cannot pay', () => {
    let s = fresh()
    own(s, 'an', [5])
    s = act(s, 'an', { type: 'offer', to: 'binh', give: { cash: 0, squares: [5], jailCards: 0 }, take: { cash: 100, squares: [], jailCards: 0 } })
    const r = applyTyphuAction(s, settings, 'binh', { type: 'counter', give: { cash: 0, squares: [], jailCards: 0 }, take: { cash: 99_999, squares: [5], jailCards: 0 } }, NOW)
    expect(r.ok).toBe(false)
  })
})

describe('timeouts', () => {
  it('plays a default action and drops the player at the third timeout in a row', () => {
    let s = fresh()
    const late = NOW + 10 * 60_000
    expect(advanceTyphuOnTimeout(s, settings, NOW)).toBe(s)
    s = advanceTyphuOnTimeout(s, settings, late, dice(1, 2))
    expect(s.players[0].timeouts).toBe(1)
    expect(s.players[0].position).toBe(3)
    s = advanceTyphuOnTimeout(s, settings, late + 120_000) // buy phase: buys when affordable
    expect(s.deeds[3]?.owner).toBe('an')
    s = advanceTyphuOnTimeout(s, settings, late + 240_000) // third timeout: bankrupt to the bank
    expect(s.players[0].bankrupt).toBe(true)
    expect(s.phase).toBe('over')
    expect(s.winner).toBe('binh')
  })
})

describe('ranking and parsing', () => {
  it('ranks players still in by net worth', () => {
    const s = fresh(['a', 'b'])
    own(s, 'a', [39])
    s.deeds[39]!.mortgaged = true
    expect(netWorth(s, 'a')).toBe(1500 + 200)
    own(s, 'b', [37])
    expect(rankTyphu(s).map((x) => x.username)).toEqual(['b', 'a'])
  })

  it('accepts only exact actions', () => {
    expect(parseTyphuAction({ type: 'roll' })).toEqual({ type: 'roll' })
    expect(parseTyphuAction({ type: 'roll', dice: [6, 6] })).toBeNull()
    expect(parseTyphuAction({ type: 'build', square: 0 })).toEqual({ type: 'build', square: 0 })
    expect(parseTyphuAction({ type: 'build', square: 40 })).toBeNull()
    expect(parseTyphuAction({ type: 'bid', amount: 0 })).toBeNull()
    expect(parseTyphuAction({ type: 'offer', to: 'b', give: { cash: 0, squares: [0], jailCards: 0 }, take: { cash: 0, squares: [], jailCards: 0 } })).toBeNull()
    expect(parseTyphuAction({ type: 'offer', to: 'b', give: { cash: 1, squares: [1, 1], jailCards: 0 }, take: { cash: 0, squares: [], jailCards: 0 } })).toBeNull()
    expect(parseTyphuAction('roll')).toBeNull()
  })
})
