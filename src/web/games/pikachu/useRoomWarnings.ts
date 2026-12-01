import { useEffect, useRef } from 'react'
import type { Cue } from './sound'

interface Warn {
  sec: number
  cue: Cue
  done: boolean
}

/**
 * Plays the "5 minutes / 1 minute left" cues once. Marks already passed milestones as done the
 * first time a clock value is seen, so joining late does not replay them (legacy behaviour).
 */
export function useRoomWarnings(
  secondsLeft: number | null,
  onWarn: (cue: Cue, minutes: number) => void,
  enabled: boolean,
): void {
  const warns = useRef<Warn[] | null>(null)
  const cb = useRef(onWarn)
  useEffect(() => {
    cb.current = onWarn
  })

  useEffect(() => {
    if (secondsLeft === null) return
    if (!warns.current) {
      warns.current = [
        { sec: 300, cue: 'warn5', done: false },
        { sec: 60, cue: 'warn1', done: false },
      ]
      for (const w of warns.current) w.done = secondsLeft < w.sec - 2
    }
    if (!enabled || secondsLeft <= 0) return
    for (const w of warns.current) {
      if (!w.done && secondsLeft <= w.sec) {
        w.done = true
        cb.current(w.cue, w.sec / 60)
      }
    }
  }, [secondsLeft, enabled])
}
