// Animates horses square by square: when a horse's position advances, the displayed position
// steps through every intermediate square, forwards or backwards. Entries from the stable and
// captures (back to the stable) are immediate.
import { useEffect, useMemo, useState } from 'react'
import type { LudoState } from '../../../shared/games/ludo/types'

export const WALK_STEP_MS = 150

export function horseKey(seatNo: number, horse: number): string {
  return `${seatNo}:${horse}`
}

function snapshot(state: LudoState): Record<string, number> {
  const out: Record<string, number> = {}
  for (const seat of state.seats) seat.horses.forEach((pos, h) => (out[horseKey(seat.seat, h)] = pos))
  return out
}

/** Displayed position per horse plus the set of horses still walking. */
export function useTokenWalk(state: LudoState, reducedMotion: boolean): { shown: Record<string, number>; walking: ReadonlySet<string> } {
  const target = useMemo(() => snapshot(state), [state])
  const [shown, setShown] = useState<Record<string, number>>(target)

  // Immediate jumps: new horses, entries from the stable, captures (backwards) and reduced motion.
  useEffect(() => {
    setShown((prev) => {
      let changed = false
      const next = { ...prev }
      for (const [key, pos] of Object.entries(target)) {
        const cur = prev[key]
        if (cur === undefined || reducedMotion || pos < 0 || cur < 0) {
          if (cur !== pos) {
            next[key] = pos
            changed = true
          }
        }
      }
      return changed ? next : prev
    })
  }, [target, reducedMotion])

  const behind = Object.keys(target).some((k) => shown[k] !== undefined && shown[k] >= 0 && target[k] >= 0 && shown[k] !== target[k])
  useEffect(() => {
    if (!behind) return
    const t = setTimeout(() => {
      setShown((prev) => {
        const next = { ...prev }
        for (const [key, pos] of Object.entries(target)) {
          if (prev[key] !== undefined && prev[key] >= 0 && pos >= 0 && prev[key] !== pos) next[key] = prev[key] + Math.sign(pos - prev[key])
        }
        return next
      })
    }, WALK_STEP_MS)
    return () => clearTimeout(t)
  }, [behind, shown, target])

  const walking = useMemo(() => {
    const set = new Set<string>()
    for (const k of Object.keys(target)) if (shown[k] !== undefined && shown[k] !== target[k]) set.add(k)
    return set
  }, [shown, target])

  // Until the jump effect runs, fall back to the target for horses unknown to `shown`.
  const merged = useMemo(() => ({ ...target, ...Object.fromEntries(Object.entries(shown).filter(([k]) => k in target)) }), [shown, target])
  return { shown: merged, walking }
}
