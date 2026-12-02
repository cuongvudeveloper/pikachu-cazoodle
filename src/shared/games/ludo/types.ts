// Cờ cá ngựa state and action contract shared by the engine, the Worker and the browser client.
// The state is public information (no hidden hands), so it is sent to every room member
// unredacted. Pure module: no DOM, no Workers globals.
//
// Board: 15x15 grid, a shared track of 56 squares (14 per quarter), one home column of 6 steps per
// seat. The geometry follows the Vietnamese board used by the reference project the owner chose.
import type { GameSettings } from '../types'

export const LUDO_SEATS = 4
export const LUDO_HORSES = 4
/** Track squares per quarter (one quarter per seat). */
export const LUDO_QUARTER = 14
export const LUDO_TRACK_LENGTH = 56
export const LUDO_HOME_STEPS = 6

/**
 * Horse progress, relative to its owner:
 *  -1       in the stable
 *  0..55    on the shared track, counted from its own start square (55 is its gate)
 *  56..61   home column steps 1..6
 * Absolute track square = (seat * 14 + progress) % 56.
 */
export const LUDO_STABLE = -1
export const LUDO_GATE = 55
export const LUDO_HOME_START = 56
export const LUDO_LAST = 61
/** A player wins when all 4 horses stand on home steps 3..6, i.e. progress >= this. */
export const LUDO_WIN_PROGRESS = 58

/** Rolls that grant another roll in a row, at most this many extra rolls per turn. */
export const LUDO_MAX_EXTRA_TURNS = 3

export type LudoSettings = GameSettings & {
  /** Which roll brings a horse out of the stable: '6' or '1-6' (a 1 or a 6). */
  exit: string
  /** May a horse pass over other horses standing in its way. */
  jump: boolean
  /** 'exact' = each home step needs its own number; 'free' = climb by the roll. */
  home: string
  /** '1' or '2' dice; with two dice each die is its own move and a double rolls again. */
  dice: string
  /** May a horse on the track move backwards: 'off', 'capture' (only when it captures) or 'any'. */
  reverse: string
  /** A horse coming out of the stable captures an opponent standing on its start square. */
  captureOnStart: boolean
  /** Added at the owner's request: after a roll the player may skip moving (the `pass` action). */
  allowPass: boolean
  /** Added at the owner's request: each seat starts with one horse on its start square. */
  startWithHorse: boolean
  /** Time limit per action in seconds (platform rule, not a game rule). */
  turnSeconds: number
  /** Cosmetic backdrop of the 3D table: 'room', 'sea', 'cosmos', 'ubermensch', 'space' or 'snow'. Not a game rule. */
  scene: string
}

export interface LudoSeatState {
  username: string
  /** 0..3, decides the start square: seat * 14. */
  seat: number
  /** Four entries, see the progress encoding above. */
  horses: number[]
  /** Consecutive actions lost to a timeout; at 3 the player is dropped (eliminated). */
  timeouts: number
  eliminated: boolean
}

export interface LudoDie {
  value: number
  used: boolean
}

export type LudoEvent =
  | { type: 'roll'; user: string; values: number[] }
  | { type: 'enter'; user: string; horse: number }
  | { type: 'move'; user: string; horse: number; from: number; to: number; dir: 1 | -1 }
  | { type: 'capture'; user: string; victim: string; horse: number }
  | { type: 'home'; user: string; horse: number; step: number }
  | { type: 'extra'; user: string }
  | { type: 'pass'; user: string; reason: 'no_move' | 'extra_cap' | 'timeout' | 'skip' }
  | { type: 'win'; user: string }
  | { type: 'dropped'; user: string }

export type LudoOverReason = 'finished' | 'last_player'

export interface LudoState {
  version: 2
  /** Players in turn order (seats may be non contiguous, e.g. 2 players use seats 0 and 2). */
  seats: LudoSeatState[]
  /** Index into `seats` of the player to act. */
  turn: number
  /** 'roll': current player must roll; 'move': must play a die; 'over': game ended. */
  phase: 'roll' | 'move' | 'over'
  /** The latest roll (one entry per die); `used` marks the dice already played. Empty before the first roll. */
  dice: LudoDie[]
  /** Extra rolls granted in a row to the current player (capped at LUDO_MAX_EXTRA_TURNS). */
  extraTurns: number
  /** Epoch ms when the current action expires, null only when phase is 'over'. */
  deadline: number | null
  /** Username of the player who brought all horses home, else null. */
  winner: string | null
  /** Why the game ended (phase 'over'), else null. */
  reason: LudoOverReason | null
  /** Most recent events, newest last, capped at 20. */
  log: LudoEvent[]
  /** Increments on every accepted action (lets clients detect new events). */
  moveCount: number
}

/** `die` is the index into `state.dice`; `dir` is -1 to move backwards (default 1). */
/** `pass` (only with the `allowPass` setting) gives up the rest of the roll instead of moving. */
export type LudoAction = { type: 'roll' } | { type: 'pass' } | { type: 'move'; horse: number; die?: number; dir?: 1 | -1 }

export type LudoActionError =
  | 'not_your_turn'
  | 'wrong_phase'
  | 'illegal_move'
  | 'game_over'
  | 'invalid_action'

export type LudoActionResult =
  | { ok: true; state: LudoState }
  | { ok: false; error: LudoActionError }

/** A horse of another seat that a move sends back to its stable. */
export interface LudoCapture {
  /** Index into `state.seats`. */
  seatIdx: number
  horse: number
}

/** One way to play one die. */
export interface LudoMove {
  horse: number
  /** Index into `state.dice`. */
  die: number
  value: number
  dir: 1 | -1
  from: number
  to: number
  /** Progress of every square stepped on, ending at `to`. */
  path: number[]
  capture: LudoCapture[]
}

/** Source of randomness in [0, 1); injected so the engine is deterministic under test. */
export type Rng = () => number

export interface LudoScore {
  /** Sum of the home steps of the horses in the home column (step 6 is worth 6). */
  home: number
  /** Sum of the track progress (0..55) of the horses still on the track. */
  track: number
}

export interface LudoRanking extends LudoScore {
  username: string
  /** 1-based; players with equal scores share a placement. */
  placement: number
  winner: boolean
  eliminated: boolean
}
