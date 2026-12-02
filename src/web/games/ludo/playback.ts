// Plays accepted states one after another: a new snapshot is only shown once the animations of
// the previous one (dice tumble, horse walk, kick) have finished, so nothing later (the next
// throw, the move hints, the turn hand-over) starts while something earlier is still moving.
// A snapshot that carries a roll *and* the move played with it (a timeout auto-move, or a fast
// opponent between two polls) is split into two stages: dice first, then the walk.
import { useEffect, useReducer, useRef } from 'react'
import type { LudoEvent, LudoState } from '../../../shared/games/ludo/types'
import { newEvents } from './announce'
import { WALK_STEP_MS } from './useTokenWalk'

/** How long the transition prev -> next animates, in ms (0 = nothing to wait for). */
export type DurationFn = (prev: LudoState, next: LudoState) => number

export interface DurationOptions {
  reduced: boolean
  /** Dice tumble of the current view. */
  diceMs: number
  /** Kick effect after the attacker lands (victim knocked back to its stable). */
  kickMs: number
}

/** Flight of a horse leaving its stable (3D spinning hop, 2D slide). */
const ENTRY_MS = 560
const SLACK_MS = 80

export function transitionMs(prev: LudoState, next: LudoState, o: DurationOptions): number {
  if (o.reduced) return 0
  const fresh = newEvents(prev.log, next.log)
  const dice = fresh.some((e) => e.type === 'roll') ? o.diceMs : 0
  let walk = 0
  for (const seat of next.seats) {
    const before = prev.seats.find((s) => s.username === seat.username)
    if (!before) continue
    seat.horses.forEach((to, h) => {
      const from = before.horses[h]
      if (from === undefined || from === to) return
      if (from >= 0 && to >= 0) walk = Math.max(walk, Math.abs(to - from) * WALK_STEP_MS)
      else if (from < 0 && to >= 0) walk = Math.max(walk, ENTRY_MS)
    })
  }
  const kick = fresh.some((e) => e.type === 'capture') ? o.kickMs : 0
  const moving = walk + kick
  return dice + moving + (moving > 0 ? SLACK_MS : 0)
}

/** Splits a roll + move snapshot into [dice stage, next]; other transitions stay [next]. */
export function stagesFor(prev: LudoState, next: LudoState): LudoState[] {
  const fresh = newEvents(prev.log, next.log)
  let r = -1
  for (let i = fresh.length - 1; i >= 0; i--) {
    if (fresh[i].type === 'roll') {
      r = i
      break
    }
  }
  if (r < 0 || !fresh.slice(r + 1).some((e) => e.type === 'move' || e.type === 'enter')) return [next]
  const roll = fresh[r] as Extract<LudoEvent, { type: 'roll' }>
  const turn = next.seats.findIndex((s) => s.username === roll.user)
  const staged: LudoState = {
    ...next,
    seats: next.seats.map((s) => ({ ...s, horses: prev.seats.find((p) => p.username === s.username)?.horses ?? s.horses })),
    turn: turn >= 0 ? turn : next.turn,
    phase: 'move',
    dice: roll.values.map((value) => ({ value, used: false })),
    winner: null,
    reason: null,
    log: next.log.slice(0, next.log.length - fresh.length + r + 1),
    // Sits between the two real snapshots, so moveCount-keyed effects fire once per stage.
    moveCount: next.moveCount - 0.5,
  }
  return [staged, next]
}

export interface Playback {
  shown: LudoState | null
  queue: LudoState[]
  /** Bumps whenever `shown` advances to a new stage. */
  seq: number
  /** Duration of the transition that produced `shown`. */
  ms: number
  idle: boolean
}

export type PlaybackAction = { type: 'push'; state: LudoState; msFor: DurationFn } | { type: 'done'; seq: number; msFor: DurationFn }

function advance(s: Playback, msFor: DurationFn): Playback {
  let { shown, queue, seq } = s
  while (queue.length > 0) {
    const next = queue[0]
    queue = queue.slice(1)
    const ms = shown ? msFor(shown, next) : 0
    shown = next
    seq += 1
    if (ms > 0) return { shown, queue, seq, ms, idle: false }
  }
  return { shown, queue, seq, ms: 0, idle: true }
}

export function playbackReducer(s: Playback, a: PlaybackAction): Playback {
  if (a.type === 'done') return a.seq !== s.seq || s.idle ? s : advance(s, a.msFor)
  const last = s.queue.length > 0 ? s.queue[s.queue.length - 1] : s.shown
  if (!last) return { ...s, shown: a.state, idle: true }
  if (a.state === last || a.state.moveCount < last.moveCount) return s
  if (a.state.moveCount === last.moveCount) {
    // Same action, fresher snapshot (deadline, eliminations...): swap it in without replaying.
    return s.queue.length > 0 ? { ...s, queue: [...s.queue.slice(0, -1), a.state] } : { ...s, shown: a.state }
  }
  const queue = [...s.queue, ...stagesFor(last, a.state)]
  return s.idle ? advance({ ...s, queue }, a.msFor) : { ...s, queue }
}

export function initialPlayback(latest: LudoState | null): Playback {
  return { shown: latest, queue: [], seq: 0, ms: 0, idle: true }
}

/**
 * The state to display and whether an animation is still playing. While `animating`, the
 * viewer can not act: hints and the roll button wait for the board to settle.
 */
export function usePlayback(latest: LudoState | null, msFor: DurationFn): { state: LudoState | null; animating: boolean } {
  const [pb, dispatch] = useReducer(playbackReducer, latest, initialPlayback)
  const msRef = useRef(msFor)
  useEffect(() => {
    msRef.current = msFor
  })
  useEffect(() => {
    if (latest) dispatch({ type: 'push', state: latest, msFor: msRef.current })
  }, [latest])
  useEffect(() => {
    if (pb.idle) return
    const seq = pb.seq
    const t = setTimeout(() => dispatch({ type: 'done', seq, msFor: msRef.current }), pb.ms)
    return () => clearTimeout(t)
  }, [pb.seq, pb.idle, pb.ms])
  // A newer snapshot not yet pushed (first render after it arrived) also counts as pending.
  const pending = latest !== null && pb.shown !== null && latest.moveCount > pb.shown.moveCount
  return { state: latest ? (pb.shown ?? latest) : null, animating: !pb.idle || pb.queue.length > 0 || pending }
}
