// Cờ tỷ phú state and action contract shared by the engine, the Worker and the browser client.
// The state is public information: card draws are made at draw time from the remaining pile with
// the server's random source, so no hidden deck order is stored. Pure module: no DOM, no Workers
// globals.
import type { GameSettings } from '../types'

export const TYPHU_SQUARES = 40
export const TYPHU_JAIL = 10
export const TYPHU_GO_TO_JAIL = 30
export const TYPHU_FREE_PARKING = 20
export const TYPHU_MAX_PLAYERS = 6
/** Bank supply of buildings (the official limit: building shortage applies). */
export const TYPHU_HOUSES = 32
export const TYPHU_HOTELS = 12
/** Building level 5 is a hotel. */
export const TYPHU_HOTEL = 5

export type TyphuSettings = GameSettings & {
  /** Official rule: a property the player declines to buy is auctioned. */
  auctions: boolean
  /** House rule (not official): taxes and fines paid to the bank go to a pot won on Bãi đỗ xe. */
  freeParking: boolean
  /** Time limit per action in seconds (platform rule, not a game rule). */
  turnSeconds: number
  /** Cosmetic backdrop of the 3D table (the Ludo themes). Not a game rule. */
  scene: string
}

export type DeckId = 'chance' | 'chest'

export interface TyphuPlayer {
  username: string
  cash: number
  /** Square 0..39. */
  position: number
  inJail: boolean
  /** Failed rolls for doubles during the current stay in jail (0..2). */
  jailRolls: number
  /** Held "ra tù miễn phí" cards, by the deck they came from. */
  jailCards: DeckId[]
  bankrupt: boolean
  /** 1 for the first player to go bankrupt, 2 for the next... null while still playing. */
  bankruptOrder: number | null
  /** Consecutive actions lost to a timeout; at 3 the player is dropped (bankrupt to the bank). */
  timeouts: number
}

/** Ownership of one buyable square. */
export interface TyphuDeed {
  owner: string | null
  /** 0..4 houses, 5 = hotel. Always 0 on stations and utilities. */
  houses: number
  mortgaged: boolean
}

export interface TyphuDebt {
  debtor: string
  /** Username, or null for the bank. */
  creditor: string | null
  amount: number
  /** A tax or fine owed to the bank: goes to the Free Parking pot when that house rule is on. */
  pot: boolean
}

export interface TyphuAuction {
  square: number
  /** Players still bidding, in bidding order. */
  bidders: string[]
  /** Index into `bidders` of the player to bid or pass. */
  turn: number
  high: number
  highBidder: string | null
}

export interface TradeSide {
  cash: number
  squares: number[]
  jailCards: number
}

export interface TyphuTrade {
  from: string
  to: string
  /** What `from` gives. */
  give: TradeSide
  /** What `from` asks of `to`. */
  take: TradeSide
}

export type TyphuEvent =
  | { type: 'roll'; user: string; dice: [number, number] }
  | { type: 'move'; user: string; from: number; to: number }
  | { type: 'salary'; user: string; amount: number }
  | { type: 'buy'; user: string; square: number; price: number }
  | { type: 'rent'; user: string; owner: string; square: number; amount: number }
  | { type: 'tax'; user: string; square: number; amount: number }
  | { type: 'card'; user: string; deck: DeckId; card: number }
  | { type: 'jail'; user: string; reason: 'square' | 'card' | 'doubles' }
  | { type: 'unjail'; user: string; how: 'doubles' | 'fine' | 'card' }
  | { type: 'pot'; user: string; amount: number }
  | { type: 'build'; user: string; square: number; houses: number }
  | { type: 'sell'; user: string; square: number; houses: number }
  | { type: 'mortgage'; user: string; square: number }
  | { type: 'unmortgage'; user: string; square: number }
  | { type: 'auction'; square: number }
  | { type: 'bid'; user: string; amount: number }
  | { type: 'won'; user: string; square: number; amount: number }
  | { type: 'unsold'; square: number }
  | { type: 'offer'; user: string; to: string }
  | { type: 'traded'; user: string; to: string }
  | { type: 'declined'; user: string; to: string }
  | { type: 'counter'; user: string; to: string }
  | { type: 'pay'; user: string; to: string | null; amount: number }
  | { type: 'bankrupt'; user: string; to: string | null }
  | { type: 'timeout'; user: string }
  | { type: 'win'; user: string }

export type TyphuPhase = 'roll' | 'buy' | 'auction' | 'debt' | 'trade' | 'done' | 'over'

export type TyphuOverReason = 'last_player'

export interface TyphuState {
  v: 1
  players: TyphuPlayer[]
  /** Index into `players` of the player whose turn it is. */
  turn: number
  /**
   * roll: the current player rolls (or leaves jail); buy: decides on the unowned square they stand
   * on; auction: `auction.bidders[auction.turn]` bids; debt: `debts[0].debtor` raises money;
   * trade: `trade.to` answers an offer; done: the current player manages, then ends the turn.
   */
  phase: TyphuPhase
  /** Phase to return to once debts, auctions and the trade are settled ('roll' or 'done'). */
  resume: 'roll' | 'done'
  /** Latest roll, null before the first. */
  dice: [number, number] | null
  /** Doubles rolled in a row this turn. */
  doubles: number
  /** One entry per square; null for squares that cannot be owned. */
  deeds: (TyphuDeed | null)[]
  housesLeft: number
  hotelsLeft: number
  /** Free Parking pot (only grows with the freeParking house rule). */
  pot: number
  /** Card ids still in each pile; a pile is refilled (minus held jail cards) when it runs out. */
  piles: Record<DeckId, number[]>
  /** The square the current player may buy (phase 'buy'). */
  offer: number | null
  auction: TyphuAuction | null
  /** Squares the bank auctions next (property of a player bankrupt to the bank). */
  auctionQueue: number[]
  debts: TyphuDebt[]
  trade: TyphuTrade | null
  /** Latest card drawn, for display. */
  lastCard: { deck: DeckId; card: number; user: string } | null
  deadline: number | null
  winner: string | null
  reason: TyphuOverReason | null
  /** Most recent events, newest last, capped at 30. */
  log: TyphuEvent[]
  moveCount: number
}

export type TyphuAction =
  | { type: 'roll' }
  | { type: 'payJail' }
  | { type: 'useJailCard' }
  | { type: 'buy' }
  | { type: 'decline' }
  | { type: 'bid'; amount: number }
  | { type: 'pass' }
  | { type: 'build'; square: number }
  | { type: 'sell'; square: number }
  | { type: 'mortgage'; square: number }
  | { type: 'unmortgage'; square: number }
  | { type: 'pay' }
  | { type: 'bankrupt' }
  | { type: 'offer'; to: string; give: TradeSide; take: TradeSide }
  /** The player answering an offer proposes other terms instead (`give`/`take` from their side). */
  | { type: 'counter'; give: TradeSide; take: TradeSide }
  | { type: 'accept' }
  | { type: 'reject' }
  | { type: 'cancel' }
  | { type: 'end' }

export type TyphuActionError = 'not_your_turn' | 'wrong_phase' | 'illegal_move' | 'game_over' | 'invalid_action'

export type TyphuActionResult = { ok: true; state: TyphuState } | { ok: false; error: TyphuActionError }

export type Rng = () => number

export interface TyphuRanking {
  username: string
  placement: number
  /** Net worth: cash + property (mortgaged at half) + buildings at cost. */
  worth: number
  cash: number
  winner: boolean
  bankrupt: boolean
}
