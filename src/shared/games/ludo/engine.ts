// Cờ cá ngựa rules engine. Pure and deterministic: no I/O, no clock (`now` is passed in) and
// randomness comes from an injected `rng`. Public functions never mutate their input; they clone
// the state and run the private "draft" helpers, which mutate that clone in place.
//
// Rules follow the reference project the owner chose (see docs/games/ludo.md). Decisions:
//  - The game ends when the first player has all 4 horses on home steps 3..6, or when at most one
//    active player is left. A game cut by the room clock is ranked by score (see rankLudo).
//  - Dice are fair (uniform 1..6); there is no luck compensation.
//  - Eliminated players' horses stay where they are but are ignored (no capture, no blocking).
//  - With `allowPass` a player may `pass` in the move phase: the rest of the roll (all unused dice)
//    is forfeited and the turn ends outright: no bonus roll, even after a 6 or a double (so a
//    player cannot decline a move just to reroll). "No legal move" and timeouts are unchanged.
//  - A timeout plays one whole roll (all dice) for the idle player; the 3rd consecutive timeout
//    eliminates them instead.
import {
  LUDO_GATE,
  LUDO_HOME_START,
  LUDO_HORSES,
  LUDO_LAST,
  LUDO_MAX_EXTRA_TURNS,
  LUDO_QUARTER,
  LUDO_STABLE,
  LUDO_TRACK_LENGTH,
  LUDO_WIN_PROGRESS,
} from './types'
import type {
  LudoAction,
  LudoActionResult,
  LudoCapture,
  LudoEvent,
  LudoMove,
  LudoRanking,
  LudoScore,
  LudoSeatState,
  LudoSettings,
  LudoState,
  Rng,
} from './types'

const MAX_LOG = 20
const MIN_TURN_SECONDS = 15
const DEFAULT_TURN_SECONDS = 45
const MAX_TIMEOUTS = 3
const DICE_SIDES = 6

const SEAT_LAYOUTS: Record<number, number[]> = { 1: [0], 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] }

// ---------------------------------------------------------------------------------------------
// Small public helpers
// ---------------------------------------------------------------------------------------------

/** Absolute track square (0..55) of a progress value, or null for stable / home column. */
export function ludoTrackSquare(seat: number, progress: number): number | null {
  if (progress < 0 || progress > LUDO_GATE) return null
  return (seat * LUDO_QUARTER + progress) % LUDO_TRACK_LENGTH
}

export const isOnTrack = (progress: number): boolean => progress >= 0 && progress <= LUDO_GATE

/** Home step 1..6, or 0 when the horse is not in the home column. */
export const homeStep = (progress: number): number => (progress >= LUDO_HOME_START ? progress - LUDO_HOME_START + 1 : 0)

/** Number of dice of a room. */
export const diceCount = (settings: LudoSettings): number => (settings.dice === '2' ? 2 : 1)

/** Rolls that bring a horse out of the stable. */
export const exitValues = (settings: LudoSettings): number[] => (settings.exit === '1-6' ? [1, 6] : [6])

/** All four horses on home steps 3..6. */
export const hasWon = (horses: ReadonlyArray<number>): boolean =>
  horses.length === LUDO_HORSES && horses.every((p) => p >= LUDO_WIN_PROGRESS)

/** True when this roll gives another roll: a 6 with one die, a double with two. */
export function earnsExtraTurn(settings: LudoSettings, values: ReadonlyArray<number>): boolean {
  if (diceCount(settings) === 2) return values.length === 2 && values[0] === values[1]
  return values[0] === DICE_SIDES
}

export function scoreOf(horses: ReadonlyArray<number>): LudoScore {
  let home = 0
  let track = 0
  for (const p of horses) {
    if (isOnTrack(p)) track += p
    else home += homeStep(p)
  }
  return { home, track }
}

export function isLudoOver(state: LudoState): boolean {
  return state.phase === 'over'
}

const isActive = (seat: LudoSeatState): boolean => !seat.eliminated

function currentSeat(state: LudoState): LudoSeatState {
  return state.seats[state.turn]
}

/** Every action has a deadline; a missing or invalid setting falls back to the default. */
function deadlineFor(settings: LudoSettings, now: number): number {
  const seconds = settings.turnSeconds >= MIN_TURN_SECONDS ? settings.turnSeconds : DEFAULT_TURN_SECONDS
  return now + seconds * 1000
}

function pushEvent(state: LudoState, event: LudoEvent): void {
  state.log.push(event)
  if (state.log.length > MAX_LOG) state.log.splice(0, state.log.length - MAX_LOG)
}

// ---------------------------------------------------------------------------------------------
// Move generation
// ---------------------------------------------------------------------------------------------

interface Occupant {
  seatIdx: number
  horse: number
}

/** Who stands on each track square (eliminated players are ignored). */
function occupancy(state: LudoState): Map<number, Occupant[]> {
  const map = new Map<number, Occupant[]>()
  state.seats.forEach((seat, seatIdx) => {
    if (seat.eliminated) return
    seat.horses.forEach((progress, horse) => {
      const sq = ludoTrackSquare(seat.seat, progress)
      if (sq === null) return
      const list = map.get(sq)
      if (list) list.push({ seatIdx, horse })
      else map.set(sq, [{ seatIdx, horse }])
    })
  })
  return map
}

function range(from: number, to: number): number[] {
  const out: number[] = []
  if (from <= to) for (let i = from; i <= to; i++) out.push(i)
  else for (let i = from; i >= to; i--) out.push(i)
  return out
}

interface RawMove {
  horse: number
  dir: 1 | -1
  from: number
  to: number
  path: number[]
  capture: LudoCapture[]
}

/** Every move one die value allows the seat at index `seatIdx`. */
function movesForValue(state: LudoState, settings: LudoSettings, seatIdx: number, value: number): RawMove[] {
  const me = state.seats[seatIdx]
  const mine = me.horses
  const occ = occupancy(state)
  const twoDice = diceCount(settings) === 2
  const at = (progress: number): Occupant[] => {
    const sq = ludoTrackSquare(me.seat, progress)
    return sq === null ? [] : (occ.get(sq) ?? [])
  }
  const ownHomeAt = (progress: number): boolean => mine.includes(progress)
  const blocked = (progress: number): boolean => (isOnTrack(progress) ? at(progress).length > 0 : ownHomeAt(progress))
  const pathClear = (steps: number[]): boolean => settings.jump || steps.slice(0, -1).every((p) => !blocked(p))
  const moves: RawMove[] = []

  /** Land on the last of `steps`: an own horse blocks, opponents on the track are captured. */
  const land = (horse: number, dir: 1 | -1, from: number, steps: number[], mustCapture = false, stackOwn = false): void => {
    const to = steps[steps.length - 1]
    if (!pathClear(steps)) return
    let capture: LudoCapture[] = []
    if (isOnTrack(to)) {
      const there = at(to)
      if (there.some((o) => o.seatIdx === seatIdx) && !stackOwn) return
      capture = there.filter((o) => o.seatIdx !== seatIdx).map((o) => ({ seatIdx: o.seatIdx, horse: o.horse }))
      if (capture.length > 0 && from === LUDO_STABLE && !settings.captureOnStart) return
    } else if (ownHomeAt(to)) {
      return
    }
    if (mustCapture && capture.length === 0) return
    moves.push({ horse, dir, from, to, path: steps, capture })
  }

  mine.forEach((from, horse) => {
    if (from === LUDO_STABLE) {
      // With two dice a double 6 brings two horses out, so they may share the start square.
      if (exitValues(settings).includes(value)) land(horse, 1, from, [0], false, twoDice)
      return
    }
    if (from < LUDO_GATE) {
      const to = from + value
      const limit = settings.home === 'free' ? LUDO_LAST : LUDO_GATE
      if (to <= limit) land(horse, 1, from, range(from + 1, to))
    } else if (from === LUDO_GATE) {
      const to = LUDO_GATE + value
      if (to <= LUDO_LAST) land(horse, 1, from, range(from + 1, to))
    } else if (from < LUDO_LAST) {
      if (settings.home === 'exact') {
        // Each step up needs exactly the number of the step it climbs to.
        const nextStep = from - LUDO_HOME_START + 2
        if (value === nextStep) land(horse, 1, from, [from + 1])
      } else if (from + value <= LUDO_LAST) {
        land(horse, 1, from, range(from + 1, from + value))
      }
    }
    // Backwards: on the track only, never behind the horse's own start square.
    if (settings.reverse !== 'off' && isOnTrack(from) && from - value >= 0) {
      land(horse, -1, from, range(from - 1, from - value), settings.reverse === 'capture')
    }
  })
  return moves
}

/** Moves of the current player for every unused die (a double offers each move once). */
export function listLegalMoves(state: LudoState, settings: LudoSettings): LudoMove[] {
  if (state.phase !== 'move') return []
  const out: LudoMove[] = []
  const seen = new Set<number>()
  state.dice.forEach((d, die) => {
    if (d.used || seen.has(d.value)) return
    seen.add(d.value)
    for (const m of movesForValue(state, settings, state.turn, d.value)) out.push({ ...m, die, value: d.value })
  })
  return out
}

// ---------------------------------------------------------------------------------------------
// Turn flow (draft helpers mutate the cloned state)
// ---------------------------------------------------------------------------------------------

function beginRoll(draft: LudoState, settings: LudoSettings, now: number): void {
  draft.phase = 'roll'
  draft.deadline = deadlineFor(settings, now)
}

function advanceTurn(draft: LudoState, settings: LudoSettings, now: number): void {
  const count = draft.seats.length
  for (let step = 1; step <= count; step++) {
    const idx = (draft.turn + step) % count
    if (isActive(draft.seats[idx])) {
      draft.turn = idx
      break
    }
  }
  draft.extraTurns = 0
  beginRoll(draft, settings, now)
}

function endMatch(draft: LudoState, reason: 'finished' | 'last_player'): void {
  draft.phase = 'over'
  draft.reason = reason
  draft.deadline = null
}

/** The roll is played out: end the game, grant an extra roll or pass the turn. */
function endRoll(draft: LudoState, settings: LudoSettings, now: number): void {
  if (draft.seats.filter(isActive).length <= 1) return endMatch(draft, 'last_player')
  const seat = currentSeat(draft)
  if (isActive(seat) && earnsExtraTurn(settings, draft.dice.map((d) => d.value))) {
    if (draft.extraTurns < LUDO_MAX_EXTRA_TURNS) {
      draft.extraTurns += 1
      pushEvent(draft, { type: 'extra', user: seat.username })
      return beginRoll(draft, settings, now)
    }
    pushEvent(draft, { type: 'pass', user: seat.username, reason: 'extra_cap' })
  }
  advanceTurn(draft, settings, now)
}

/** After a roll or a played die: wait for a move if one exists, else the roll is over. */
function offerMoves(draft: LudoState, settings: LudoSettings, now: number): void {
  if (listLegalMoves({ ...draft, phase: 'move' }, settings).length > 0) {
    draft.phase = 'move'
    draft.deadline = deadlineFor(settings, now)
    return
  }
  if (!draft.dice.some((d) => d.used)) {
    pushEvent(draft, { type: 'pass', user: currentSeat(draft).username, reason: 'no_move' })
  }
  endRoll(draft, settings, now)
}

function performRoll(draft: LudoState, settings: LudoSettings, now: number, rng: Rng): void {
  const seat = currentSeat(draft)
  const values = Array.from({ length: diceCount(settings) }, () => Math.min(DICE_SIDES, 1 + Math.floor(rng() * DICE_SIDES)))
  draft.dice = values.map((value) => ({ value, used: false }))
  pushEvent(draft, { type: 'roll', user: seat.username, values })
  offerMoves(draft, settings, now)
}

/** The player gives up the rest of the roll and the turn passes at once (no bonus roll). */
function performPass(draft: LudoState, settings: LudoSettings, now: number): void {
  pushEvent(draft, { type: 'pass', user: currentSeat(draft).username, reason: 'skip' })
  advanceTurn(draft, settings, now)
}

function performMove(draft: LudoState, settings: LudoSettings, move: LudoMove, now: number): void {
  const seat = currentSeat(draft)
  draft.dice[move.die].used = true
  seat.horses[move.horse] = move.to
  if (move.from === LUDO_STABLE) pushEvent(draft, { type: 'enter', user: seat.username, horse: move.horse })
  else pushEvent(draft, { type: 'move', user: seat.username, horse: move.horse, from: move.from, to: move.to, dir: move.dir })
  for (const c of move.capture) {
    const owner = draft.seats[c.seatIdx]
    owner.horses[c.horse] = LUDO_STABLE
    pushEvent(draft, { type: 'capture', user: seat.username, victim: owner.username, horse: c.horse })
  }
  if (move.to >= LUDO_HOME_START && move.from < LUDO_HOME_START) {
    pushEvent(draft, { type: 'home', user: seat.username, horse: move.horse, step: homeStep(move.to) })
  }
  if (hasWon(seat.horses)) {
    draft.winner = seat.username
    pushEvent(draft, { type: 'win', user: seat.username })
    return endMatch(draft, 'finished')
  }
  offerMoves(draft, settings, now)
}

// ---------------------------------------------------------------------------------------------
// Public engine API
// ---------------------------------------------------------------------------------------------

export function createLudoState(settings: LudoSettings, usernames: string[], now: number, rng: Rng = Math.random): LudoState {
  const layout = SEAT_LAYOUTS[usernames.length]
  if (!layout) throw new RangeError(`Ludo supports 1..4 players, got ${usernames.length}`)
  const draft: LudoState = {
    version: 2,
    seats: usernames.map((username, i) => ({
      username,
      seat: layout[i],
      horses: Array.from({ length: LUDO_HORSES }, (_, h) => (settings.startWithHorse && h === 0 ? 0 : LUDO_STABLE)),
      timeouts: 0,
      eliminated: false,
    })),
    turn: Math.min(usernames.length - 1, Math.floor(rng() * usernames.length)),
    phase: 'roll',
    dice: [],
    extraTurns: 0,
    deadline: null,
    winner: null,
    reason: null,
    log: [],
    moveCount: 0,
  }
  beginRoll(draft, settings, now)
  return draft
}

/** Strict validation of an action body; null when it is not exactly a known action. */
export function parseLudoAction(raw: unknown): LudoAction | null {
  if (!isObject(raw)) return null
  const keys = Object.keys(raw)
  if (raw.type === 'roll') return keys.length === 1 ? { type: 'roll' } : null
  if (raw.type === 'pass') return keys.length === 1 ? { type: 'pass' } : null
  if (raw.type !== 'move') return null
  if (keys.some((k) => k !== 'type' && k !== 'horse' && k !== 'die' && k !== 'dir')) return null
  if (!isIntIn(raw.horse, 0, LUDO_HORSES - 1)) return null
  const action: { type: 'move'; horse: number; die?: number; dir?: 1 | -1 } = { type: 'move', horse: raw.horse }
  if ('die' in raw) {
    if (!isIntIn(raw.die, 0, 1)) return null
    action.die = raw.die
  }
  if ('dir' in raw) {
    if (raw.dir !== 1 && raw.dir !== -1) return null
    action.dir = raw.dir
  }
  return action
}

/** The legal move an action asks for, or null. Without `die` the first matching die is used. */
function findMove(state: LudoState, settings: LudoSettings, action: Extract<LudoAction, { type: 'move' }>): LudoMove | null {
  const dir = action.dir ?? 1
  let value: number | null = null
  if (action.die !== undefined) {
    const die = state.dice[action.die]
    if (!die || die.used) return null
    value = die.value
  }
  const found = listLegalMoves(state, settings).find((m) => m.horse === action.horse && m.dir === dir && (value === null || m.value === value))
  return found ?? null
}

export function applyLudoAction(
  state: LudoState,
  settings: LudoSettings,
  actor: string,
  action: LudoAction,
  now: number,
  rng: Rng = Math.random
): LudoActionResult {
  if (state.phase === 'over') return { ok: false, error: 'game_over' }
  const parsed = parseLudoAction(action)
  if (!parsed) return { ok: false, error: 'invalid_action' }
  if (currentSeat(state).username !== actor) return { ok: false, error: 'not_your_turn' }
  if (state.phase !== (parsed.type === 'roll' ? 'roll' : 'move')) return { ok: false, error: 'wrong_phase' }
  if (parsed.type === 'pass' && !settings.allowPass) return { ok: false, error: 'illegal_move' }
  let move: LudoMove | null = null
  if (parsed.type === 'move') {
    move = findMove(state, settings, parsed)
    if (!move) return { ok: false, error: 'illegal_move' }
  }
  const next = structuredClone(state)
  currentSeat(next).timeouts = 0
  if (move) performMove(next, settings, move, now)
  else if (parsed.type === 'pass') performPass(next, settings, now)
  else performRoll(next, settings, now, rng)
  next.moveCount += 1
  return { ok: true, state: next }
}

/** Auto-play preference: capture, reach home, leave the stable, advance; backwards only to capture. */
function scoreMove(state: LudoState, move: LudoMove): number {
  let score = 0
  for (const c of move.capture) score += 100 + state.seats[c.seatIdx].horses[c.horse]
  if (move.from === LUDO_STABLE) score += 55
  if (move.to >= LUDO_HOME_START) score += 60 + (move.to - LUDO_HOME_START) * 4
  else if (move.to === LUDO_GATE) score += 40
  if (move.dir < 0 && move.capture.length === 0) score -= 30
  if (move.dir > 0 && isOnTrack(move.to)) score += (move.to - Math.max(0, move.from)) * 0.8
  return score
}

function pickAutoMove(state: LudoState, legal: LudoMove[]): LudoMove {
  return legal.reduce((best, m) => (scoreMove(state, m) > scoreMove(state, best) ? m : best))
}

/** Plays one whole roll for the current player (all dice), stopping when an extra roll begins. */
function autoPlay(draft: LudoState, settings: LudoSettings, now: number, rng: Rng): void {
  const startTurn = draft.turn
  const startExtra = draft.extraTurns
  if (draft.phase === 'roll') performRoll(draft, settings, now, rng)
  while (draft.phase === 'move' && draft.turn === startTurn && draft.extraTurns === startExtra) {
    const legal = listLegalMoves(draft, settings)
    if (legal.length === 0) return
    performMove(draft, settings, pickAutoMove(draft, legal), now)
  }
}

function eliminateCurrent(draft: LudoState, settings: LudoSettings, now: number): void {
  const seat = currentSeat(draft)
  seat.eliminated = true
  pushEvent(draft, { type: 'dropped', user: seat.username })
  if (draft.seats.filter(isActive).length <= 1) return endMatch(draft, 'last_player')
  advanceTurn(draft, settings, now)
}

/**
 * Handles an expired deadline: the server plays one roll for the idle player, or eliminates them
 * at the 3rd consecutive timeout. Returns the SAME object when nothing happened. Handles one
 * timeout per call; each call renews the deadline, so callers invoke it again on the next tick.
 */
export function advanceLudoOnTimeout(state: LudoState, settings: LudoSettings, now: number, rng: Rng = Math.random): LudoState {
  if (state.phase === 'over') return state
  // A running state without a deadline (should not happen) is treated as expired so it cannot hang.
  if (state.deadline !== null && now < state.deadline) return state
  const next = structuredClone(state)
  const seat = currentSeat(next)
  pushEvent(next, { type: 'pass', user: seat.username, reason: 'timeout' })
  seat.timeouts += 1
  if (seat.timeouts >= MAX_TIMEOUTS) eliminateCurrent(next, settings, now)
  else autoPlay(next, settings, now, rng)
  next.moveCount += 1
  return next
}

/**
 * Removes a player (account deleted, forfeit): marks them eliminated, passes the turn if it was
 * theirs and re-evaluates the end of the match. Returns the SAME object when the user is unknown
 * or already eliminated, or when the match is already over.
 */
export function dropLudoPlayer(state: LudoState, settings: LudoSettings, username: string, now: number): LudoState {
  if (state.phase === 'over') return state
  const idx = state.seats.findIndex((s) => s.username === username)
  if (idx < 0 || !isActive(state.seats[idx])) return state
  const next = structuredClone(state)
  next.seats[idx].eliminated = true
  pushEvent(next, { type: 'dropped', user: username })
  if (next.seats.filter(isActive).length <= 1) endMatch(next, 'last_player')
  else if (idx === next.turn) advanceTurn(next, settings, now)
  next.moveCount += 1
  return next
}

// ---------------------------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------------------------

const compareScores = (a: LudoScore, b: LudoScore): number => b.home - a.home || b.track - a.track

/** Competition ranking ("1224"): equal scores share the lower number. */
function rankGroup(seats: LudoSeatState[], first: number, winner: string | null): LudoRanking[] {
  const rows = seats.map((s) => ({ s, score: scoreOf(s.horses) }))
  rows.sort((a, b) => compareScores(a.score, b.score))
  return rows.map((row) => {
    const idx = rows.findIndex((r) => compareScores(r.score, row.score) === 0)
    return {
      username: row.s.username,
      placement: first + idx,
      ...row.score,
      winner: row.s.username === winner,
      eliminated: row.s.eliminated,
    }
  })
}

/**
 * Best first: the winner, then active players by điểm chuồng (home steps) then điểm đường (track
 * progress), then eliminated players the same way. Used for finished games and for games the room
 * clock cuts short.
 */
export function rankLudo(state: LudoState): LudoRanking[] {
  const winnerSeat = state.seats.find((s) => s.username === state.winner)
  const placed = winnerSeat ? rankGroup([winnerSeat], 1, state.winner) : []
  const rest = state.seats.filter((s) => s !== winnerSeat)
  const field = rest.filter(isActive)
  const dropped = rest.filter((s) => s.eliminated)
  return [...placed, ...rankGroup(field, placed.length + 1, null), ...rankGroup(dropped, placed.length + field.length + 1, null)]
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

function isSeat(v: unknown): v is LudoSeatState {
  return (
    isObject(v) &&
    typeof v.username === 'string' &&
    isIntIn(v.seat, 0, 3) &&
    Array.isArray(v.horses) &&
    v.horses.length === LUDO_HORSES &&
    v.horses.every((h) => isIntIn(h, LUDO_STABLE, LUDO_LAST)) &&
    isIntIn(v.timeouts, 0, 1000) &&
    typeof v.eliminated === 'boolean'
  )
}

function isDie(v: unknown): boolean {
  return isObject(v) && isIntIn(v.value, 1, DICE_SIDES) && typeof v.used === 'boolean'
}

/** Structural check of a stored/received state. */
export function isLudoState(v: unknown): v is LudoState {
  return (
    isObject(v) &&
    v.version === 2 &&
    Array.isArray(v.seats) &&
    v.seats.length > 0 &&
    v.seats.length <= 4 &&
    v.seats.every(isSeat) &&
    isIntIn(v.turn, 0, v.seats.length - 1) &&
    (v.phase === 'roll' || v.phase === 'move' || v.phase === 'over') &&
    Array.isArray(v.dice) &&
    v.dice.length <= 2 &&
    v.dice.every(isDie) &&
    isIntIn(v.extraTurns, 0, 100) &&
    (v.deadline === null || typeof v.deadline === 'number') &&
    (v.winner === null || typeof v.winner === 'string') &&
    (v.reason === null || v.reason === 'finished' || v.reason === 'last_player') &&
    Array.isArray(v.log) &&
    isIntIn(v.moveCount, 0, Number.MAX_SAFE_INTEGER)
  )
}
