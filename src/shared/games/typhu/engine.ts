// Cờ tỷ phú rules engine. Pure and deterministic: no I/O, no clock (`now` is passed in) and
// randomness comes from an injected `rng`. Public functions never mutate their input; they clone the
// state and run the private "draft" helpers, which mutate that clone in place.
//
// Rules are the genre's standard rules (see docs/games/typhu.md): two dice, doubles roll again and
// three doubles in a row go to jail; buy or auction an unowned property; rent doubles on bare lots of
// a full colour group; even building with a limited supply of 32 houses and 12 hotels; mortgages at
// half price with 10% interest; jail by fine, card or doubles (three tries); bankruptcy hands every
// asset to the creditor (to the bank: properties are auctioned). Decisions of this implementation:
//  - Rent, taxes and card payments are collected automatically.
//  - Only the player whose turn it is builds, mortgages and proposes trades; a player in debt may
//    sell buildings and mortgage to raise money.
//  - Bids are made in turn order; a pass leaves the auction. Bids are capped by cash on hand.
//  - A timeout plays a safe default for the idle player; the 3rd consecutive timeout makes them
//    bankrupt to the bank.
import { BOARD, BUYABLE, GROUP_SQUARES, JAIL_FINE, SALARY, START_CASH, STATIONS, STATION_RENT, UTILITIES, UTILITY_FACTOR, isBuyable, lotAt, mortgageValue, priceOf, transferInterest, unmortgageCost } from './board'
import { CARDS, JAIL_FREE_CARD } from './cards'
import {
  TYPHU_GO_TO_JAIL,
  TYPHU_HOTEL,
  TYPHU_HOTELS,
  TYPHU_HOUSES,
  TYPHU_JAIL,
  TYPHU_MAX_PLAYERS,
  TYPHU_SQUARES,
} from './types'
import type {
  DeckId,
  Rng,
  TradeSide,
  TyphuAction,
  TyphuActionResult,
  TyphuDeed,
  TyphuEvent,
  TyphuPhase,
  TyphuPlayer,
  TyphuRanking,
  TyphuSettings,
  TyphuState,
} from './types'

const MAX_LOG = 30
const MIN_TURN_SECONDS = 15
const DEFAULT_TURN_SECONDS = 60
const MAX_TIMEOUTS = 3
const MAX_JAIL_ROLLS = 3
const DECKS: readonly DeckId[] = ['chance', 'chest']

// ---------------------------------------------------------------------------------------------
// Small public helpers
// ---------------------------------------------------------------------------------------------

export function isTyphuOver(state: TyphuState): boolean {
  return state.phase === 'over'
}

/** Username expected to act now, null when the game is over. */
export function actorOf(state: TyphuState): string | null {
  switch (state.phase) {
    case 'auction':
      return state.auction?.bidders[state.auction.turn] ?? null
    case 'debt':
      return state.debts[0]?.debtor ?? null
    case 'trade':
      return state.trade?.to ?? null
    case 'over':
      return null
    default:
      return state.players[state.turn]?.username ?? null
  }
}

export function findPlayer(state: TyphuState, username: string): TyphuPlayer | undefined {
  return state.players.find((p) => p.username === username)
}

const isActive = (p: TyphuPlayer): boolean => !p.bankrupt

/** Squares a player owns, in board order. */
export function ownedBy(state: TyphuState, username: string): number[] {
  return BUYABLE.filter((sq) => state.deeds[sq]?.owner === username)
}

function deedAt(state: TyphuState, square: number): TyphuDeed | null {
  return state.deeds[square] ?? null
}

/** True when `username` owns every lot of the square's colour group. */
export function ownsGroup(state: TyphuState, square: number, username: string): boolean {
  const lot = lotAt(square)
  return !!lot && GROUP_SQUARES[lot.group].every((s) => state.deeds[s]?.owner === username)
}

/** True when any lot of the square's group carries buildings (stations/utilities: never). */
export function groupHasBuildings(state: TyphuState, square: number): boolean {
  const lot = lotAt(square)
  return !!lot && GROUP_SQUARES[lot.group].some((s) => (state.deeds[s]?.houses ?? 0) > 0)
}

/** Rent owed on landing (0 when unowned or mortgaged). `mode` comes from the "nearest" cards. */
export function rentFor(state: TyphuState, square: number, diceTotal: number, mode: 'normal' | 'double' | 'utility10' = 'normal'): number {
  const sq = BOARD[square]
  const deed = deedAt(state, square)
  if (!sq || !deed || !deed.owner || deed.mortgaged) return 0
  const owner = deed.owner
  if (sq.kind === 'lot') {
    if (deed.houses > 0) return sq.rent[deed.houses]
    return sq.rent[0] * (ownsGroup(state, square, owner) ? 2 : 1)
  }
  if (sq.kind === 'station') {
    const n = STATIONS.filter((s) => state.deeds[s]?.owner === owner).length
    return STATION_RENT[n - 1] * (mode === 'double' ? 2 : 1)
  }
  if (sq.kind === 'utility') {
    const n = UTILITIES.filter((s) => state.deeds[s]?.owner === owner).length
    return diceTotal * (mode === 'utility10' ? 10 : UTILITY_FACTOR[n - 1])
  }
  return 0
}

/** Cost of the next building step on a lot (house, or the hotel). */
export const buildCost = (square: number): number => lotAt(square)?.house ?? 0

/** Net worth for the timed-game ranking: cash + property (mortgaged at half) + buildings at cost. */
export function netWorth(state: TyphuState, username: string): number {
  const p = findPlayer(state, username)
  if (!p) return 0
  let worth = p.cash
  for (const sq of ownedBy(state, username)) {
    const deed = state.deeds[sq]!
    worth += deed.mortgaged ? priceOf(sq) - mortgageValue(sq) : priceOf(sq)
    worth += deed.houses * buildCost(sq)
  }
  return worth
}

function turnDeadline(settings: TyphuSettings, now: number): number {
  const seconds = settings.turnSeconds >= MIN_TURN_SECONDS ? settings.turnSeconds : DEFAULT_TURN_SECONDS
  return now + seconds * 1000
}

function pushEvent(state: TyphuState, event: TyphuEvent): void {
  state.log.push(event)
  if (state.log.length > MAX_LOG) state.log.splice(0, state.log.length - MAX_LOG)
}

function rollDie(rng: Rng): number {
  return Math.min(6, 1 + Math.floor(rng() * 6))
}

function current(draft: TyphuState): TyphuPlayer {
  return draft.players[draft.turn]
}

function must(draft: TyphuState, username: string): TyphuPlayer {
  const p = findPlayer(draft, username)
  if (!p) throw new Error(`unknown player ${username}`)
  return p
}

// ---------------------------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------------------------

function credit(draft: TyphuState, settings: TyphuSettings, creditor: string | null, amount: number, pot: boolean): void {
  if (creditor !== null) must(draft, creditor).cash += amount
  else if (pot && settings.freeParking) draft.pot += amount
}

/** Pays at once when the debtor has the cash, otherwise records a debt to settle first. */
function charge(draft: TyphuState, settings: TyphuSettings, debtor: TyphuPlayer, creditor: string | null, amount: number, pot = false): void {
  if (amount <= 0 || debtor.bankrupt) return
  if (debtor.cash >= amount) {
    debtor.cash -= amount
    credit(draft, settings, creditor, amount, pot)
    return
  }
  draft.debts.push({ debtor: debtor.username, creditor, amount, pot })
}

// ---------------------------------------------------------------------------------------------
// Movement and squares
// ---------------------------------------------------------------------------------------------

function sendToJail(draft: TyphuState, p: TyphuPlayer, reason: 'square' | 'card' | 'doubles'): void {
  p.position = TYPHU_JAIL
  p.inJail = true
  p.jailRolls = 0
  draft.doubles = 0
  draft.resume = 'done'
  pushEvent(draft, { type: 'jail', user: p.username, reason })
}

/** Moves forward to `to`, paying the salary when Xuất phát is passed or reached. */
function advanceTo(draft: TyphuState, p: TyphuPlayer, to: number): void {
  const from = p.position
  p.position = to
  pushEvent(draft, { type: 'move', user: p.username, from, to })
  if (to < from) {
    p.cash += SALARY
    pushEvent(draft, { type: 'salary', user: p.username, amount: SALARY })
  }
}

type RentMode = 'normal' | 'double' | 'utility10'

function land(draft: TyphuState, settings: TyphuSettings, p: TyphuPlayer, diceTotal: number, rng: Rng, mode: RentMode = 'normal'): void {
  const square = p.position
  const sq = BOARD[square]
  if (isBuyable(sq)) {
    const deed = draft.deeds[square]!
    if (deed.owner === null) {
      draft.offer = square
      return
    }
    if (deed.owner === p.username || deed.mortgaged) return
    let total = diceTotal
    if (mode === 'utility10') total = rollDie(rng) + rollDie(rng)
    const amount = rentFor(draft, square, total, mode)
    pushEvent(draft, { type: 'rent', user: p.username, owner: deed.owner, square, amount })
    charge(draft, settings, p, deed.owner, amount)
    return
  }
  switch (sq.kind) {
    case 'tax':
      pushEvent(draft, { type: 'tax', user: p.username, square, amount: sq.amount })
      charge(draft, settings, p, null, sq.amount, true)
      return
    case 'chance':
    case 'chest':
      drawCard(draft, settings, p, sq.kind, diceTotal, rng)
      return
    case 'gotojail':
      sendToJail(draft, p, 'square')
      return
    case 'parking':
      if (settings.freeParking && draft.pot > 0) {
        p.cash += draft.pot
        pushEvent(draft, { type: 'pot', user: p.username, amount: draft.pot })
        draft.pot = 0
      }
      return
    default:
      return
  }
}

function refillPile(draft: TyphuState, deck: DeckId): void {
  const held = draft.players.some((p) => p.jailCards.includes(deck))
  draft.piles[deck] = CARDS[deck].map((_, i) => i).filter((i) => !(held && i === JAIL_FREE_CARD[deck]))
}

function drawCard(draft: TyphuState, settings: TyphuSettings, p: TyphuPlayer, deck: DeckId, diceTotal: number, rng: Rng): void {
  if (draft.piles[deck].length === 0) refillPile(draft, deck)
  const pile = draft.piles[deck]
  const idx = Math.min(pile.length - 1, Math.floor(rng() * pile.length))
  const card = pile.splice(idx, 1)[0]
  draft.lastCard = { deck, card, user: p.username }
  pushEvent(draft, { type: 'card', user: p.username, deck, card })
  const effect = CARDS[deck][card].effect
  switch (effect.t) {
    case 'money':
      if (effect.amount > 0) p.cash += effect.amount
      else charge(draft, settings, p, null, -effect.amount, true)
      return
    case 'goto':
      advanceTo(draft, p, effect.square)
      land(draft, settings, p, diceTotal, rng)
      return
    case 'nearest': {
      const targets = effect.kind === 'station' ? STATIONS : UTILITIES
      const ahead = targets.find((s) => s > p.position) ?? targets[0]
      advanceTo(draft, p, ahead)
      land(draft, settings, p, diceTotal, rng, effect.kind === 'station' ? 'double' : 'utility10')
      return
    }
    case 'back': {
      const from = p.position
      p.position = (p.position - effect.steps + TYPHU_SQUARES) % TYPHU_SQUARES
      pushEvent(draft, { type: 'move', user: p.username, from, to: p.position })
      land(draft, settings, p, diceTotal, rng)
      return
    }
    case 'jail':
      sendToJail(draft, p, 'card')
      return
    case 'jailFree':
      p.jailCards.push(deck)
      return
    case 'repairs': {
      let houses = 0
      let hotels = 0
      for (const sq of ownedBy(draft, p.username)) {
        const h = draft.deeds[sq]!.houses
        if (h === TYPHU_HOTEL) hotels++
        else houses += h
      }
      charge(draft, settings, p, null, houses * effect.house + hotels * effect.hotel, true)
      return
    }
    case 'each':
      for (const other of draft.players) {
        if (other === p || !isActive(other)) continue
        if (effect.amount > 0) charge(draft, settings, other, p.username, effect.amount)
        else charge(draft, settings, p, other.username, -effect.amount)
      }
      return
  }
}

// ---------------------------------------------------------------------------------------------
// Flow
// ---------------------------------------------------------------------------------------------

function endGame(draft: TyphuState): void {
  const alive = draft.players.filter(isActive)
  draft.phase = 'over'
  draft.reason = 'last_player'
  draft.deadline = null
  draft.auction = null
  draft.trade = null
  draft.offer = null
  draft.debts = []
  if (alive.length === 1) {
    draft.winner = alive[0].username
    pushEvent(draft, { type: 'win', user: alive[0].username })
  }
}

function nextTurn(draft: TyphuState): void {
  const count = draft.players.length
  for (let step = 1; step <= count; step++) {
    const idx = (draft.turn + step) % count
    if (isActive(draft.players[idx])) {
      draft.turn = idx
      break
    }
  }
  draft.doubles = 0
  draft.offer = null
  draft.resume = 'roll'
  draft.phase = 'roll'
}

function startAuction(draft: TyphuState, square: number): void {
  const n = draft.players.length
  const bidders: string[] = []
  for (let step = 0; step < n; step++) {
    const p = draft.players[(draft.turn + step) % n]
    if (isActive(p)) bidders.push(p.username)
  }
  draft.auction = { square, bidders, turn: 0, high: 0, highBidder: null }
  pushEvent(draft, { type: 'auction', square })
}

/** Closes the auction when it is decided. Returns true when it closed. */
function settleAuction(draft: TyphuState): boolean {
  const a = draft.auction
  if (!a) return true
  // Keep the turn on the same bidder when someone before them in the order dropped out.
  const up = a.bidders[a.turn]
  a.bidders = a.bidders.filter((u) => isActive(must(draft, u)))
  const still = up === undefined ? -1 : a.bidders.indexOf(up)
  if (still >= 0) a.turn = still
  if (a.highBidder !== null && !isActive(must(draft, a.highBidder))) {
    a.highBidder = null
    a.high = 0
  }
  const close = (): true => {
    draft.auction = null
    return true
  }
  if (a.bidders.length === 0) {
    pushEvent(draft, { type: 'unsold', square: a.square })
    return close()
  }
  if (a.bidders.length === 1 && a.highBidder === a.bidders[0]) {
    const winner = must(draft, a.highBidder)
    if (winner.cash < a.high) {
      pushEvent(draft, { type: 'unsold', square: a.square })
      return close()
    }
    winner.cash -= a.high
    draft.deeds[a.square] = { owner: winner.username, houses: 0, mortgaged: false }
    pushEvent(draft, { type: 'won', user: winner.username, square: a.square, amount: a.high })
    return close()
  }
  a.turn %= a.bidders.length
  if (a.bidders[a.turn] === a.highBidder) a.turn = (a.turn + 1) % a.bidders.length
  return false
}

/** Settles whatever interrupts the turn (debts, auctions, a trade), then returns to it. */
function proceed(draft: TyphuState, settings: TyphuSettings, now: number): void {
  if (draft.phase === 'over') return
  if (draft.players.filter(isActive).length <= 1) return endGame(draft)
  draft.deadline = turnDeadline(settings, now)
  draft.debts = draft.debts.filter((d) => isActive(must(draft, d.debtor)))
  if (draft.debts.length > 0) {
    draft.phase = 'debt'
    return
  }
  while (true) {
    if (draft.auction && !settleAuction(draft)) {
      draft.phase = 'auction'
      return
    }
    const next = draft.auctionQueue.shift()
    if (next === undefined) break
    startAuction(draft, next)
  }
  if (draft.trade) {
    draft.phase = 'trade'
    return
  }
  const cur = current(draft)
  if (!isActive(cur)) return nextTurn(draft)
  if (draft.offer !== null) {
    draft.phase = 'buy'
    return
  }
  draft.phase = draft.resume
}

/** Hands everything to the creditor (a player) or back to the bank, then removes the player. */
function declareBankrupt(draft: TyphuState, settings: TyphuSettings, p: TyphuPlayer, creditorName: string | null): void {
  const creditor = creditorName === null ? null : findPlayer(draft, creditorName)
  const heir = creditor && isActive(creditor) && creditor !== p ? creditor : null
  pushEvent(draft, { type: 'bankrupt', user: p.username, to: heir?.username ?? null })
  p.bankrupt = true
  p.bankruptOrder = draft.players.filter((x) => x.bankruptOrder !== null).length + 1
  // Buildings go back to the bank at half their cost.
  for (const sq of ownedBy(draft, p.username)) {
    const deed = draft.deeds[sq]!
    if (deed.houses > 0) {
      p.cash += Math.floor((deed.houses * buildCost(sq)) / 2)
      if (deed.houses === TYPHU_HOTEL) draft.hotelsLeft += 1
      else draft.housesLeft += deed.houses
      deed.houses = 0
    }
  }
  draft.debts = draft.debts.filter((d) => d.debtor !== p.username)
  for (const d of draft.debts) if (d.creditor === p.username) d.creditor = null
  const cash = Math.max(0, p.cash)
  p.cash = 0
  const squares = ownedBy(draft, p.username)
  if (heir) {
    heir.cash += cash
    for (const sq of squares) {
      draft.deeds[sq]!.owner = heir.username
      if (draft.deeds[sq]!.mortgaged) charge(draft, settings, heir, null, transferInterest(sq))
    }
    heir.jailCards.push(...p.jailCards)
  } else {
    for (const sq of squares) {
      draft.deeds[sq] = { owner: null, houses: 0, mortgaged: false }
      if (settings.auctions) draft.auctionQueue.push(sq)
    }
    for (const deck of p.jailCards) draft.piles[deck].push(JAIL_FREE_CARD[deck])
  }
  p.jailCards = []
  if (draft.trade && (draft.trade.from === p.username || draft.trade.to === p.username)) draft.trade = null
  if (draft.offer !== null && current(draft) === p) draft.offer = null
}

// ---------------------------------------------------------------------------------------------
// Actions (draft helpers return false when the action is illegal)
// ---------------------------------------------------------------------------------------------

function doRoll(draft: TyphuState, settings: TyphuSettings, rng: Rng): boolean {
  const p = current(draft)
  const dice: [number, number] = [rollDie(rng), rollDie(rng)]
  const total = dice[0] + dice[1]
  const double = dice[0] === dice[1]
  draft.dice = dice
  draft.lastCard = null
  pushEvent(draft, { type: 'roll', user: p.username, dice })
  if (p.inJail) {
    draft.resume = 'done'
    if (double) {
      p.inJail = false
      p.jailRolls = 0
      pushEvent(draft, { type: 'unjail', user: p.username, how: 'doubles' })
    } else {
      p.jailRolls += 1
      if (p.jailRolls < MAX_JAIL_ROLLS) return true
      // Third failed try: pay the fine, then move by this roll.
      p.inJail = false
      p.jailRolls = 0
      pushEvent(draft, { type: 'unjail', user: p.username, how: 'fine' })
      charge(draft, settings, p, null, JAIL_FINE, true)
    }
  } else if (double) {
    draft.doubles += 1
    if (draft.doubles >= 3) {
      sendToJail(draft, p, 'doubles')
      return true
    }
    draft.resume = 'roll'
  } else {
    draft.resume = 'done'
  }
  advanceTo(draft, p, (p.position + total) % TYPHU_SQUARES)
  land(draft, settings, p, total, rng)
  return true
}

function doPayJail(draft: TyphuState, settings: TyphuSettings): boolean {
  const p = current(draft)
  if (!p.inJail || p.cash < JAIL_FINE) return false
  p.cash -= JAIL_FINE
  credit(draft, settings, null, JAIL_FINE, true)
  p.inJail = false
  p.jailRolls = 0
  pushEvent(draft, { type: 'unjail', user: p.username, how: 'fine' })
  return true
}

function doUseJailCard(draft: TyphuState): boolean {
  const p = current(draft)
  const deck = p.jailCards.pop()
  if (!p.inJail || !deck) return false
  draft.piles[deck].push(JAIL_FREE_CARD[deck])
  p.inJail = false
  p.jailRolls = 0
  pushEvent(draft, { type: 'unjail', user: p.username, how: 'card' })
  return true
}

function doBuy(draft: TyphuState): boolean {
  const p = current(draft)
  const sq = draft.offer
  if (sq === null || draft.deeds[sq]?.owner !== null || p.cash < priceOf(sq)) return false
  p.cash -= priceOf(sq)
  draft.deeds[sq] = { owner: p.username, houses: 0, mortgaged: false }
  draft.offer = null
  pushEvent(draft, { type: 'buy', user: p.username, square: sq, price: priceOf(sq) })
  return true
}

function doDecline(draft: TyphuState, settings: TyphuSettings): boolean {
  const sq = draft.offer
  if (sq === null) return false
  draft.offer = null
  if (settings.auctions) startAuction(draft, sq)
  return true
}

function doBid(draft: TyphuState, actor: TyphuPlayer, amount: number): boolean {
  const a = draft.auction
  if (!a || amount <= a.high || amount > actor.cash) return false
  a.high = amount
  a.highBidder = actor.username
  a.turn = (a.turn + 1) % a.bidders.length
  pushEvent(draft, { type: 'bid', user: actor.username, amount })
  return true
}

function doPassBid(draft: TyphuState): boolean {
  const a = draft.auction
  if (!a) return false
  a.bidders.splice(a.turn, 1)
  return true
}

/** Even-building check: may the owner add a building step to this lot? */
export function canBuild(state: TyphuState, username: string, square: number): boolean {
  const lot = lotAt(square)
  const deed = deedAt(state, square)
  const p = findPlayer(state, username)
  if (!lot || !deed || !p || deed.owner !== username || deed.houses >= TYPHU_HOTEL) return false
  if (!ownsGroup(state, square, username)) return false
  const group = GROUP_SQUARES[lot.group].map((s) => state.deeds[s]!)
  if (group.some((d) => d.mortgaged)) return false
  if (deed.houses > Math.min(...group.map((d) => d.houses))) return false
  if (deed.houses === 4 ? state.hotelsLeft < 1 : state.housesLeft < 1) return false
  return p.cash >= lot.house
}

/** Even-selling check: may the owner sell one building step of this lot? */
export function canSell(state: TyphuState, username: string, square: number): boolean {
  const lot = lotAt(square)
  const deed = deedAt(state, square)
  if (!lot || !deed || deed.owner !== username || deed.houses === 0) return false
  const group = GROUP_SQUARES[lot.group].map((s) => state.deeds[s]!)
  return deed.houses >= Math.max(...group.map((d) => d.houses))
}

export function canMortgage(state: TyphuState, username: string, square: number): boolean {
  const deed = deedAt(state, square)
  return !!deed && deed.owner === username && !deed.mortgaged && !groupHasBuildings(state, square)
}

export function canUnmortgage(state: TyphuState, username: string, square: number): boolean {
  const deed = deedAt(state, square)
  const p = findPlayer(state, username)
  return !!deed && !!p && deed.owner === username && deed.mortgaged && p.cash >= unmortgageCost(square)
}

function doBuild(draft: TyphuState, p: TyphuPlayer, square: number): boolean {
  if (!canBuild(draft, p.username, square)) return false
  const deed = draft.deeds[square]!
  if (deed.houses === 4) {
    draft.hotelsLeft -= 1
    draft.housesLeft += 4
  } else {
    draft.housesLeft -= 1
  }
  deed.houses += 1
  p.cash -= buildCost(square)
  pushEvent(draft, { type: 'build', user: p.username, square, houses: deed.houses })
  return true
}

function doSell(draft: TyphuState, p: TyphuPlayer, square: number): boolean {
  if (!canSell(draft, p.username, square)) return false
  const deed = draft.deeds[square]!
  const half = Math.floor(buildCost(square) / 2)
  if (deed.houses === TYPHU_HOTEL) {
    // The hotel goes back for 4 houses; when the bank is short of houses it breaks down further.
    const houses = Math.min(4, draft.housesLeft)
    draft.hotelsLeft += 1
    draft.housesLeft -= houses
    p.cash += half * (TYPHU_HOTEL - houses)
    deed.houses = houses
  } else {
    draft.housesLeft += 1
    p.cash += half
    deed.houses -= 1
  }
  pushEvent(draft, { type: 'sell', user: p.username, square, houses: deed.houses })
  return true
}

function doMortgage(draft: TyphuState, p: TyphuPlayer, square: number): boolean {
  if (!canMortgage(draft, p.username, square)) return false
  draft.deeds[square]!.mortgaged = true
  p.cash += mortgageValue(square)
  pushEvent(draft, { type: 'mortgage', user: p.username, square })
  return true
}

function doUnmortgage(draft: TyphuState, p: TyphuPlayer, square: number): boolean {
  if (!canUnmortgage(draft, p.username, square)) return false
  draft.deeds[square]!.mortgaged = false
  p.cash -= unmortgageCost(square)
  pushEvent(draft, { type: 'unmortgage', user: p.username, square })
  return true
}

function doPayDebt(draft: TyphuState, settings: TyphuSettings): boolean {
  const debt = draft.debts[0]
  if (!debt) return false
  const p = must(draft, debt.debtor)
  if (p.cash < debt.amount) return false
  p.cash -= debt.amount
  draft.debts.shift()
  credit(draft, settings, debt.creditor, debt.amount, debt.pot)
  pushEvent(draft, { type: 'pay', user: p.username, to: debt.creditor, amount: debt.amount })
  return true
}

function doBankrupt(draft: TyphuState, settings: TyphuSettings): boolean {
  const debt = draft.debts[0]
  if (!debt) return false
  declareBankrupt(draft, settings, must(draft, debt.debtor), debt.creditor)
  return true
}

/** Whether one side of a trade can hand over what it lists. */
function sideValid(state: TyphuState, p: TyphuPlayer, side: TradeSide): boolean {
  if (side.cash > p.cash || side.jailCards > p.jailCards.length) return false
  return side.squares.every((sq) => state.deeds[sq]?.owner === p.username && !groupHasBuildings(state, sq))
}

/** Puts `p`'s terms to `other`; false when they are empty or either side cannot hand them over. */
function propose(draft: TyphuState, p: TyphuPlayer, other: TyphuPlayer, give: TradeSide, take: TradeSide): boolean {
  const empty = (s: TradeSide) => s.cash === 0 && s.jailCards === 0 && s.squares.length === 0
  if (empty(give) && empty(take)) return false
  if (!sideValid(draft, p, give) || !sideValid(draft, other, take)) return false
  draft.trade = { from: p.username, to: other.username, give, take }
  return true
}

function doOffer(draft: TyphuState, p: TyphuPlayer, action: Extract<TyphuAction, { type: 'offer' }>): boolean {
  const other = findPlayer(draft, action.to)
  if (!other || other === p || !isActive(other)) return false
  if (!propose(draft, p, other, action.give, action.take)) return false
  pushEvent(draft, { type: 'offer', user: p.username, to: other.username })
  return true
}

/** The answering player haggles: their terms replace the offer and the proposer now answers. */
function doCounter(draft: TyphuState, p: TyphuPlayer, action: Extract<TyphuAction, { type: 'counter' }>): boolean {
  const t = draft.trade
  if (!t || t.to !== p.username) return false
  const other = must(draft, t.from)
  if (!propose(draft, p, other, action.give, action.take)) return false
  pushEvent(draft, { type: 'counter', user: p.username, to: other.username })
  return true
}

/** Moves one side's cash, deeds and cards. Returns the mortgaged squares the receiver took. */
function handOver(draft: TyphuState, from: TyphuPlayer, to: TyphuPlayer, side: TradeSide): number[] {
  from.cash -= side.cash
  to.cash += side.cash
  for (const sq of side.squares) draft.deeds[sq]!.owner = to.username
  for (let i = 0; i < side.jailCards; i++) {
    const deck = from.jailCards.pop()
    if (deck) to.jailCards.push(deck)
  }
  return side.squares.filter((sq) => draft.deeds[sq]!.mortgaged)
}

function doAccept(draft: TyphuState, settings: TyphuSettings): boolean {
  const t = draft.trade
  if (!t) return false
  const from = must(draft, t.from)
  const to = must(draft, t.to)
  if (!sideValid(draft, from, t.give) || !sideValid(draft, to, t.take)) return false
  // Swap everything first, then the new owner of each mortgaged property pays the 10% interest.
  const toGot = handOver(draft, from, to, t.give)
  const fromGot = handOver(draft, to, from, t.take)
  for (const sq of toGot) charge(draft, settings, to, null, transferInterest(sq))
  for (const sq of fromGot) charge(draft, settings, from, null, transferInterest(sq))
  draft.trade = null
  pushEvent(draft, { type: 'traded', user: to.username, to: from.username })
  return true
}

function doReject(draft: TyphuState): boolean {
  const t = draft.trade
  if (!t) return false
  draft.trade = null
  pushEvent(draft, { type: 'declined', user: t.to, to: t.from })
  return true
}

// ---------------------------------------------------------------------------------------------
// Public engine API
// ---------------------------------------------------------------------------------------------

export function createTyphuState(settings: TyphuSettings, usernames: string[], now: number, rng: Rng = Math.random): TyphuState {
  if (usernames.length < 1 || usernames.length > TYPHU_MAX_PLAYERS) throw new RangeError(`Cờ tỷ phú supports 1..6 players, got ${usernames.length}`)
  const state: TyphuState = {
    v: 1,
    players: usernames.map((username) => ({
      username,
      cash: START_CASH,
      position: 0,
      inJail: false,
      jailRolls: 0,
      jailCards: [],
      bankrupt: false,
      bankruptOrder: null,
      timeouts: 0,
    })),
    turn: Math.min(usernames.length - 1, Math.floor(rng() * usernames.length)),
    phase: 'roll',
    resume: 'roll',
    dice: null,
    doubles: 0,
    deeds: BOARD.map((sq) => (isBuyable(sq) ? { owner: null, houses: 0, mortgaged: false } : null)),
    housesLeft: TYPHU_HOUSES,
    hotelsLeft: TYPHU_HOTELS,
    pot: 0,
    piles: { chance: CARDS.chance.map((_, i) => i), chest: CARDS.chest.map((_, i) => i) },
    offer: null,
    auction: null,
    auctionQueue: [],
    debts: [],
    trade: null,
    lastCard: null,
    deadline: turnDeadline(settings, now),
    winner: null,
    reason: null,
    log: [],
    moveCount: 0,
  }
  return state
}

const SQUARE_ACTIONS = new Set(['build', 'sell', 'mortgage', 'unmortgage'])
const BARE_ACTIONS = new Set(['roll', 'payJail', 'useJailCard', 'buy', 'decline', 'pass', 'pay', 'bankrupt', 'accept', 'reject', 'cancel', 'end'])

function parseSide(raw: unknown): TradeSide | null {
  if (!isObject(raw)) return null
  if (Object.keys(raw).some((k) => k !== 'cash' && k !== 'squares' && k !== 'jailCards')) return null
  if (!isIntIn(raw.cash, 0, 1_000_000) || !isIntIn(raw.jailCards, 0, 2) || !Array.isArray(raw.squares)) return null
  if (raw.squares.length > BUYABLE.length || !raw.squares.every((s) => isIntIn(s, 0, TYPHU_SQUARES - 1) && BUYABLE.includes(s))) return null
  if (new Set(raw.squares).size !== raw.squares.length) return null
  return { cash: raw.cash, squares: [...(raw.squares as number[])], jailCards: raw.jailCards }
}

/** Strict validation of an action body; null when it is not exactly a known action. */
export function parseTyphuAction(raw: unknown): TyphuAction | null {
  if (!isObject(raw) || typeof raw.type !== 'string') return null
  const keys = Object.keys(raw)
  const t = raw.type
  if (BARE_ACTIONS.has(t)) return keys.length === 1 ? ({ type: t } as TyphuAction) : null
  if (SQUARE_ACTIONS.has(t)) {
    if (keys.length !== 2 || !isIntIn(raw.square, 0, TYPHU_SQUARES - 1)) return null
    return { type: t as 'build', square: raw.square }
  }
  if (t === 'bid') {
    if (keys.length !== 2 || !isIntIn(raw.amount, 1, 1_000_000)) return null
    return { type: 'bid', amount: raw.amount }
  }
  if (t === 'offer') {
    if (keys.some((k) => k !== 'type' && k !== 'to' && k !== 'give' && k !== 'take')) return null
    if (typeof raw.to !== 'string' || raw.to.length === 0 || raw.to.length > 64) return null
    const give = parseSide(raw.give)
    const take = parseSide(raw.take)
    if (!give || !take) return null
    return { type: 'offer', to: raw.to, give, take }
  }
  if (t === 'counter') {
    if (keys.some((k) => k !== 'type' && k !== 'give' && k !== 'take')) return null
    const give = parseSide(raw.give)
    const take = parseSide(raw.take)
    if (!give || !take) return null
    return { type: 'counter', give, take }
  }
  return null
}

/** Phases in which each action may be sent. */
const ALLOWED: Record<TyphuAction['type'], ReadonlyArray<TyphuPhase>> = {
  roll: ['roll'],
  payJail: ['roll'],
  useJailCard: ['roll'],
  buy: ['buy'],
  decline: ['buy'],
  bid: ['auction'],
  pass: ['auction'],
  build: ['roll', 'buy', 'done'],
  sell: ['roll', 'buy', 'done', 'debt'],
  mortgage: ['roll', 'buy', 'done', 'debt'],
  unmortgage: ['roll', 'buy', 'done'],
  pay: ['debt'],
  bankrupt: ['debt'],
  offer: ['roll', 'done'],
  counter: ['trade'],
  accept: ['trade'],
  reject: ['trade'],
  cancel: ['trade'],
  end: ['done'],
}

function perform(draft: TyphuState, settings: TyphuSettings, actor: TyphuPlayer, action: TyphuAction, rng: Rng): boolean {
  switch (action.type) {
    case 'roll':
      return doRoll(draft, settings, rng)
    case 'payJail':
      return doPayJail(draft, settings)
    case 'useJailCard':
      return doUseJailCard(draft)
    case 'buy':
      return doBuy(draft)
    case 'decline':
      return doDecline(draft, settings)
    case 'bid':
      return doBid(draft, actor, action.amount)
    case 'pass':
      return doPassBid(draft)
    case 'build':
      return doBuild(draft, actor, action.square)
    case 'sell':
      return doSell(draft, actor, action.square)
    case 'mortgage':
      return doMortgage(draft, actor, action.square)
    case 'unmortgage':
      return doUnmortgage(draft, actor, action.square)
    case 'pay':
      return doPayDebt(draft, settings)
    case 'bankrupt':
      return doBankrupt(draft, settings)
    case 'offer':
      return doOffer(draft, actor, action)
    case 'counter':
      return doCounter(draft, actor, action)
    case 'accept':
      return doAccept(draft, settings)
    case 'reject':
    case 'cancel':
      return doReject(draft)
    case 'end':
      draft.resume = 'roll'
      nextTurn(draft)
      return true
  }
}

export function applyTyphuAction(
  state: TyphuState,
  settings: TyphuSettings,
  actor: string,
  action: TyphuAction,
  now: number,
  rng: Rng = Math.random,
): TyphuActionResult {
  if (state.phase === 'over') return { ok: false, error: 'game_over' }
  const parsed = parseTyphuAction(action)
  if (!parsed) return { ok: false, error: 'invalid_action' }
  const player = findPlayer(state, actor)
  if (!player || player.bankrupt) return { ok: false, error: 'not_your_turn' }
  // The proposer may withdraw a pending offer; everything else belongs to the expected actor.
  const isCancel = parsed.type === 'cancel'
  const expected = isCancel ? state.trade?.from : actorOf(state)
  if (expected !== actor) return { ok: false, error: 'not_your_turn' }
  if (!ALLOWED[parsed.type].includes(state.phase)) return { ok: false, error: 'wrong_phase' }
  const next = structuredClone(state)
  const me = must(next, actor)
  if (!perform(next, settings, me, parsed, rng)) return { ok: false, error: 'illegal_move' }
  me.timeouts = 0
  proceed(next, settings, now)
  next.moveCount += 1
  return { ok: true, state: next }
}

// ---------------------------------------------------------------------------------------------
// Timeouts and leaving
// ---------------------------------------------------------------------------------------------

/** Sells buildings and mortgages property until `need` cash is on hand (or nothing is left). */
function liquidate(draft: TyphuState, p: TyphuPlayer, need: number): void {
  while (p.cash < need) {
    const owned = ownedBy(draft, p.username)
    const sell = owned.find((sq) => canSell(draft, p.username, sq))
    if (sell !== undefined) {
      doSell(draft, p, sell)
      continue
    }
    const mortgage = owned.find((sq) => canMortgage(draft, p.username, sq))
    if (mortgage === undefined) return
    doMortgage(draft, p, mortgage)
  }
}

/** A safe default for the idle actor: what a cautious player would do. */
function autoAct(draft: TyphuState, settings: TyphuSettings, actor: TyphuPlayer, rng: Rng): void {
  switch (draft.phase) {
    case 'roll':
      doRoll(draft, settings, rng)
      return
    case 'buy':
      if (!doBuy(draft)) doDecline(draft, settings)
      return
    case 'auction':
      doPassBid(draft)
      return
    case 'debt': {
      const debt = draft.debts[0]
      liquidate(draft, actor, debt.amount)
      if (!doPayDebt(draft, settings)) doBankrupt(draft, settings)
      return
    }
    case 'trade':
      doReject(draft)
      return
    case 'done':
      nextTurn(draft)
      return
    default:
      return
  }
}

/**
 * Handles an expired deadline: plays a default action for the idle actor, or makes them bankrupt
 * to the bank at the 3rd consecutive timeout. Returns the SAME object when nothing happened.
 */
export function advanceTyphuOnTimeout(state: TyphuState, settings: TyphuSettings, now: number, rng: Rng = Math.random): TyphuState {
  if (state.phase === 'over') return state
  if (state.deadline !== null && now < state.deadline) return state
  const next = structuredClone(state)
  const name = actorOf(next)
  const actor = name === null ? undefined : findPlayer(next, name)
  if (actor) {
    pushEvent(next, { type: 'timeout', user: actor.username })
    actor.timeouts += 1
    if (actor.timeouts >= MAX_TIMEOUTS) declareBankrupt(next, settings, actor, null)
    else autoAct(next, settings, actor, rng)
  }
  proceed(next, settings, now)
  next.moveCount += 1
  return next
}

/**
 * Removes a player (account deleted, forfeit): bankrupt to the bank. Returns the SAME object when
 * the user is unknown or already out, or when the match is over.
 */
export function dropTyphuPlayer(state: TyphuState, settings: TyphuSettings, username: string, now: number): TyphuState {
  if (state.phase === 'over') return state
  const p = findPlayer(state, username)
  if (!p || p.bankrupt) return state
  const next = structuredClone(state)
  declareBankrupt(next, settings, must(next, username), null)
  proceed(next, settings, now)
  next.moveCount += 1
  return next
}

// ---------------------------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------------------------

/**
 * Best first: the winner, then players still in the game by net worth (the official rule for a
 * game with a time limit), then bankrupt players, the last to go bankrupt first. Equal net worth
 * shares a placement.
 */
export function rankTyphu(state: TyphuState): TyphuRanking[] {
  const row = (p: TyphuPlayer) => ({ username: p.username, worth: netWorth(state, p.username), cash: p.cash, winner: p.username === state.winner, bankrupt: p.bankrupt })
  const alive = state.players.filter(isActive).map(row)
  alive.sort((a, b) => Number(b.winner) - Number(a.winner) || b.worth - a.worth)
  const out: TyphuRanking[] = []
  alive.forEach((r, i) => {
    const prev = out[i - 1]
    const tied = prev && !prev.winner && !r.winner && prev.worth === r.worth
    out.push({ ...r, placement: tied ? prev.placement : i + 1 })
  })
  const gone = state.players.filter((p) => p.bankrupt).sort((a, b) => (b.bankruptOrder ?? 0) - (a.bankruptOrder ?? 0))
  gone.forEach((p, i) => out.push({ ...row(p), placement: alive.length + i + 1 }))
  return out
}

// ---------------------------------------------------------------------------------------------
// Runtime guards (stored JSON and request bodies are untrusted)
// ---------------------------------------------------------------------------------------------

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function isIntIn(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
}

const isDeck = (v: unknown): v is DeckId => v === 'chance' || v === 'chest'

function isPlayer(v: unknown): v is TyphuPlayer {
  return (
    isObject(v) &&
    typeof v.username === 'string' &&
    typeof v.cash === 'number' &&
    isIntIn(v.position, 0, TYPHU_SQUARES - 1) &&
    typeof v.inJail === 'boolean' &&
    isIntIn(v.jailRolls, 0, MAX_JAIL_ROLLS) &&
    Array.isArray(v.jailCards) &&
    v.jailCards.every(isDeck) &&
    typeof v.bankrupt === 'boolean' &&
    (v.bankruptOrder === null || isIntIn(v.bankruptOrder, 1, TYPHU_MAX_PLAYERS)) &&
    isIntIn(v.timeouts, 0, 1000)
  )
}

function isDeed(v: unknown): boolean {
  return v === null || (isObject(v) && (v.owner === null || typeof v.owner === 'string') && isIntIn(v.houses, 0, TYPHU_HOTEL) && typeof v.mortgaged === 'boolean')
}

const PHASES: ReadonlyArray<unknown> = ['roll', 'buy', 'auction', 'debt', 'trade', 'done', 'over']

/** Structural check of a stored/received state. */
export function isTyphuState(v: unknown): v is TyphuState {
  return (
    isObject(v) &&
    v.v === 1 &&
    Array.isArray(v.players) &&
    v.players.length > 0 &&
    v.players.length <= TYPHU_MAX_PLAYERS &&
    v.players.every(isPlayer) &&
    isIntIn(v.turn, 0, v.players.length - 1) &&
    PHASES.includes(v.phase) &&
    (v.resume === 'roll' || v.resume === 'done') &&
    (v.dice === null || (Array.isArray(v.dice) && v.dice.length === 2 && v.dice.every((d) => isIntIn(d, 1, 6)))) &&
    Array.isArray(v.deeds) &&
    v.deeds.length === TYPHU_SQUARES &&
    v.deeds.every(isDeed) &&
    isIntIn(v.housesLeft, 0, TYPHU_HOUSES) &&
    isIntIn(v.hotelsLeft, 0, TYPHU_HOTELS) &&
    typeof v.pot === 'number' &&
    isObject(v.piles) &&
    DECKS.every((d) => Array.isArray((v.piles as Record<string, unknown>)[d])) &&
    (v.offer === null || isIntIn(v.offer, 0, TYPHU_SQUARES - 1)) &&
    (v.auction === null || isObject(v.auction)) &&
    Array.isArray(v.auctionQueue) &&
    Array.isArray(v.debts) &&
    (v.trade === null || isObject(v.trade)) &&
    (v.deadline === null || typeof v.deadline === 'number') &&
    (v.winner === null || typeof v.winner === 'string') &&
    Array.isArray(v.log) &&
    isIntIn(v.moveCount, 0, Number.MAX_SAFE_INTEGER)
  )
}

/** Square the GO-TO-JAIL corner sends to (exported for the client's board labels). */
export const JAIL_SQUARES = { jail: TYPHU_JAIL, goToJail: TYPHU_GO_TO_JAIL } as const
