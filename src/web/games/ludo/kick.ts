// The "đá" (kick) effect: detects a capture in a freshly accepted state, waits until the capturing
// horse has finished walking to the target square, then exposes the active kick to the 2D and 3D
// boards. Both boards play the flight/impact from CSS or frame callbacks, so nothing here causes a
// per-frame React render. The log of the state is the only source (no rule is re-derived).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LUDO_CHARACTERS } from '../../../shared/games/ludo/characters'
import { LUDO_STABLE, type LudoEvent, type LudoState } from '../../../shared/games/ludo/types'
import type { CaptureEffect, SeatInfo } from './seats'
import { playSfx } from './sound'
import { WALK_STEP_MS, horseKey } from './useTokenWalk'

export interface KickVictim {
  seat: number
  horse: number
  /** Position the victim was kicked off (track square). */
  fromPos: number
}

export interface Kick {
  /** moveCount of the state that produced it: unique per capture action. */
  id: number
  attackerSeat: number
  attackerHorse: number
  /** Attacker's square after the move (where the contact happens). */
  to: number
  /** Square the attacker came from, or LUDO_STABLE when it entered the board. */
  from: number
  dir: 1 | -1
  effect: CaptureEffect
  /** Character id of the attacker (member choice), if any. */
  characterId: string | null
  color: string
  victims: KickVictim[]
}

/** An unfolding kick: `startedAt` is performance.now() when the attacker reached the square. */
export interface ActiveKick {
  kick: Kick
  startedAt: number
  reduced: boolean
}

/** Seconds between the start of the kick and the contact (wind-up + projectile flight). */
export const KICK_IMPACT_S = 0.62
/** How long a victim flies, and the stagger between several victims. */
export const KICK_FLIGHT_S = 0.9
export const KICK_STAGGER_S = 0.12
/** Total lifetime of one kick's overlays in seconds (last victim landed + dust). */
export const KICK_TOTAL_S = 2.4

export type KickStyle = 'ball' | 'skill' | 'rocket' | 'charge'

/** What the 3D board plays: the character's own effect, or a headbutt charge for the plain horse. */
export function kickStyle(effect: CaptureEffect, characterId: string | null): KickStyle {
  if (!characterId || characterId === 'horse' || !LUDO_CHARACTERS.some((c) => c.id === characterId)) return 'charge'
  return effect
}

/** Capture of the newest action in `state`, or null when the newest action captured nothing. */
export function extractKick(state: LudoState, before: Record<string, number>, infos: SeatInfo[]): Kick | null {
  const log: LudoEvent[] = state.log
  let at = -1
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].type === 'move' || log[i].type === 'enter') {
      at = i
      break
    }
  }
  if (at < 0) return null
  const move = log[at]
  if (move.type !== 'move' && move.type !== 'enter') return null
  const tail = log.slice(at + 1)
  // A later roll/pass belongs to a newer action: its capture was already played.
  if (tail.some((e) => e.type === 'roll' || (e.type === 'pass' && e.reason !== 'extra_cap'))) return null
  const attacker = infos.find((i) => i.seat.username === move.user)
  if (!attacker) return null
  const victims: KickVictim[] = []
  for (const e of tail) {
    if (e.type !== 'capture' || e.user !== move.user) continue
    const owner = infos.find((i) => i.seat.username === e.victim)
    if (!owner) continue
    const fromPos = before[horseKey(owner.seat.seat, e.horse)]
    if (fromPos === undefined || fromPos < 0) continue
    victims.push({ seat: owner.seat.seat, horse: e.horse, fromPos })
  }
  if (victims.length === 0) return null
  return {
    id: state.moveCount,
    attackerSeat: attacker.seat.seat,
    attackerHorse: move.horse,
    to: attacker.seat.horses[move.horse],
    from: move.type === 'enter' ? LUDO_STABLE : move.from,
    dir: move.type === 'enter' ? 1 : move.dir,
    effect: attacker.effect,
    characterId: attacker.member?.choice ?? null,
    color: attacker.color,
    victims,
  }
}

export function snapshotPositions(state: LudoState): Record<string, number> {
  const out: Record<string, number> = {}
  for (const seat of state.seats) seat.horses.forEach((pos, h) => (out[horseKey(seat.seat, h)] = pos))
  return out
}

export interface KickSequence {
  /** Victims keep this position (key -> square) until the attacker has arrived. */
  held: Record<string, number> | null
  active: ActiveKick | null
}

/**
 * Starts one kick per newly seen capture (deduped by moveCount; older or repeated states are
 * ignored) and releases it once the attacker's walk has ended. `state` must already be the
 * freshest one (useFreshestState).
 */
export function useKickSequence(state: LudoState | null, infos: SeatInfo[], reducedMotion: boolean): KickSequence {
  const seen = useRef<number | null>(null)
  const prev = useRef<Record<string, number> | null>(null)
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())
  const flush = useRef<(() => void) | null>(null)
  const [seq, setSeq] = useState<KickSequence>({ held: null, active: null })

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach(clearTimeout)
      pending.clear()
    }
  }, [])

  // Layout effect: the victim must be held before the first paint of the new state.
  useLayoutEffect(() => {
    if (!state) return
    if (seen.current !== null && state.moveCount <= seen.current) return
    const first = seen.current === null
    seen.current = state.moveCount
    const before = prev.current
    prev.current = snapshotPositions(state)
    if (first || !before) return
    const kick = extractKick(state, before, infos)
    if (!kick) return

    // A kick still waiting for its attacker is released immediately; the new one takes over.
    flush.current?.()
    const steps = kick.from < 0 ? 0 : Math.abs(kick.to - kick.from)
    const walkMs = reducedMotion ? 0 : steps * WALK_STEP_MS + 60
    const held: Record<string, number> = {}
    for (const v of kick.victims) held[horseKey(v.seat, v.horse)] = v.fromPos

    const release = () => {
      flush.current = null
      setSeq({ held: null, active: { kick, startedAt: performance.now(), reduced: reducedMotion } })
      if (reducedMotion) {
        playSfx('kick')
      } else {
        playSfx('whoosh')
        const hit = setTimeout(() => {
          timers.current.delete(hit)
          playSfx('kick')
        }, KICK_IMPACT_S * 1000)
        timers.current.add(hit)
      }
      const end = setTimeout(() => {
        timers.current.delete(end)
        setSeq((cur) => (cur.active?.kick.id === kick.id ? { held: null, active: null } : cur))
      }, (reducedMotion ? 1100 : KICK_TOTAL_S * 1000) + 100)
      timers.current.add(end)
    }

    if (walkMs === 0) {
      release()
      return
    }
    setSeq({ held, active: null })
    const t = setTimeout(() => {
      timers.current.delete(t)
      release()
    }, walkMs)
    timers.current.add(t)
    flush.current = () => {
      clearTimeout(t)
      timers.current.delete(t)
      release()
    }
  }, [state, infos, reducedMotion])

  return seq
}
