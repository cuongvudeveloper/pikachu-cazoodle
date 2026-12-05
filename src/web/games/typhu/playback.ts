// Client-side animation pacing for Cờ tỷ phú, after ../ludo/playback.ts and ../ludo/useTokenWalk.ts.
//
// usePlayback shows accepted snapshots one after another: a new one only appears once the previous
// one's dice throw and token walk have finished, and a roll that also moved a token is split so
// the dice land first. useTokenWalk then steps each token square by square along the moves of the
// log, and flies it straight to jail when it is sent there.
import { useEffect, useReducer, useRef, useState } from 'react'
import type { TyphuState } from '../../../shared/games/typhu/types'
import { JUMP_MS, pathsBetween, stagesFor, stepMs } from './motion'

export type DurationFn = (prev: TyphuState, next: TyphuState) => number

interface Playback {
  shown: TyphuState | null
  queue: TyphuState[]
  seq: number
  ms: number
  idle: boolean
}

type PlaybackAction = { type: 'push'; state: TyphuState; msFor: DurationFn } | { type: 'done'; seq: number; msFor: DurationFn }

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
    // Same action, fresher snapshot (deadline...): swap it in without replaying.
    return s.queue.length > 0 ? { ...s, queue: [...s.queue.slice(0, -1), a.state] } : { ...s, shown: a.state }
  }
  const queue = [...s.queue, ...stagesFor(last, a.state)]
  return s.idle ? advance({ ...s, queue }, a.msFor) : { ...s, queue }
}

export function initialPlayback(latest: TyphuState | null): Playback {
  return { shown: latest, queue: [], seq: 0, ms: 0, idle: true }
}

/** The state to display and whether an animation is still playing (actions wait meanwhile). */
export function usePlayback(latest: TyphuState | null, msFor: DurationFn): { state: TyphuState | null; animating: boolean } {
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
  const pending = latest !== null && pb.shown !== null && latest.moveCount > pb.shown.moveCount
  return { state: latest ? (pb.shown ?? latest) : null, animating: !pb.idle || pb.queue.length > 0 || pending }
}

/** Where a token is drawn and how it got there: a hop of `ms`, or a flight when `jump`. */
export interface ShownSpot {
  square: number
  ms: number
  jump: boolean
}

type Spots = Record<string, ShownSpot>
type Queued = ShownSpot[]

function targetSpots(state: TyphuState | null): Spots {
  const out: Spots = {}
  for (const p of state?.players ?? []) out[p.username] = { square: p.position, ms: 0, jump: false }
  return out
}

/** Displayed square per player, stepping through every square of each move. */
export function useTokenWalk(state: TyphuState | null, reduced: boolean): Spots {
  const [shown, setShown] = useState<Spots>(() => targetSpots(state))
  const [tick, setTick] = useState(0)
  const prevRef = useRef(state)
  const stateRef = useRef(state)
  const queue = useRef<Record<string, Queued>>({})
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  useEffect(() => {
    const prev = prevRef.current
    stateRef.current = state
    if (prev === state) return
    prevRef.current = state
    if (!prev || !state || reduced || state.moveCount < prev.moveCount) {
      queue.current = {}
    } else {
      for (const [user, steps] of Object.entries(pathsBetween(prev, state))) {
        const per = stepMs(steps.filter((s) => !s.jump).length)
        ;(queue.current[user] ??= []).push(...steps.map((s) => ({ square: s.square, jump: s.jump, ms: s.jump ? JUMP_MS : per })))
      }
    }
    // A running timer picks the new steps up when it fires; otherwise start now.
    if (!timer.current) setTick((n) => n + 1)
  }, [state, reduced])

  useEffect(() => {
    if (tick === 0) return
    const heads: Spots = {}
    let wait = 0
    for (const [user, q] of Object.entries(queue.current)) {
      const step = q.shift()
      if (!step) continue
      heads[user] = step
      wait = Math.max(wait, step.ms)
    }
    for (const user of Object.keys(queue.current)) if (queue.current[user].length === 0) delete queue.current[user]
    if (wait === 0) {
      // Nothing left to walk: settle on the real positions (also covers moves the capped log lost).
      const target = targetSpots(stateRef.current)
      setShown((cur) => {
        const same = Object.keys(target).length === Object.keys(cur).length && Object.entries(target).every(([u, t]) => cur[u]?.square === t.square)
        return same ? cur : target
      })
      return
    }
    // Tokens not stepping now drop their last hop, so a stack shifting around them slides instead.
    setShown((cur) => {
      const next: Spots = {}
      for (const [u, s] of Object.entries(cur)) next[u] = heads[u] ?? (s.ms === 0 && !s.jump ? s : { square: s.square, ms: 0, jump: false })
      return { ...next, ...heads }
    })
    timer.current = setTimeout(() => {
      timer.current = null
      setTick((n) => n + 1)
    }, wait)
  }, [tick])

  return shown
}
