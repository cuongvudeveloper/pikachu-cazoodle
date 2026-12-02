// Screen-level effects shared by the 2D and 3D views: the turn banner, event callouts, the victory
// confetti and the ambient glow behind the table. All overlays are aria-hidden (the live region in
// Match already announces events) and never take pointer events.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { LudoEvent, LudoState } from '../../../shared/games/ludo/types'
import { calloutFor, newEvents, type Callout } from './announce'
import type { SeatInfo } from './seats'

const BANNER_MS = 1500
const CALLOUT_MS = 2400
const PARTY_MS = 4200
const MAX_CALLOUTS = 3

interface Banner {
  id: number
  text: string
  color: string
  mine: boolean
}
interface ShownCallout extends Callout {
  id: number
  color: string
}
interface Party {
  id: number
  text: string
  color: string
}

/** Deterministic pseudo-random numbers so render stays pure. */
function seeded(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

const CONFETTI_COLORS = ['#f5c842', '#e11d48', '#3a86ff', '#2fa882', '#fbeee6', '#f08a24']
const CONFETTI = Array.from({ length: 90 }, (_, i) => ({
  left: seeded(i + 1) * 100,
  delay: seeded(i + 101) * 0.9,
  duration: 2.2 + seeded(i + 201) * 1.6,
  drift: (seeded(i + 301) - 0.5) * 220,
  spin: 360 + seeded(i + 401) * 900,
  w: 6 + seeded(i + 501) * 6,
  h: 8 + seeded(i + 601) * 10,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  round: i % 5 === 0,
}))

const ORBS = Array.from({ length: 9 }, (_, i) => ({
  left: seeded(i + 701) * 100,
  top: seeded(i + 801) * 100,
  size: 80 + seeded(i + 901) * 200,
  delay: -seeded(i + 1001) * 14,
  duration: 12 + seeded(i + 1101) * 10,
  color: i % 3 === 0 ? 'rgba(245,200,66,0.10)' : i % 3 === 1 ? 'rgba(225,29,72,0.10)' : 'rgba(255,240,220,0.06)',
}))

/** Slowly drifting soft lights behind the board. */
export function Ambient({ reduced }: { reduced: boolean }) {
  if (reduced) return null
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {ORBS.map((o, i) => (
        <span
          key={i}
          className="ludo-orb"
          style={{
            left: `${o.left}%`,
            top: `${o.top}%`,
            width: o.size,
            height: o.size,
            background: `radial-gradient(circle, ${o.color} 0%, transparent 70%)`,
            animationDelay: `${o.delay}s`,
            animationDuration: `${o.duration}s`,
          }}
        />
      ))}
    </div>
  )
}

export interface MatchFxProps {
  state: LudoState
  infos: SeatInfo[]
  me: string | null
  reduced: boolean
  nameOf: (username: string) => string
}

/** Watches each fresh state and plays the matching overlay. */
export function MatchFx({ state, infos, me, reduced, nameOf }: MatchFxProps) {
  const seen = useRef<number | null>(null)
  const prevLog = useRef<LudoEvent[]>([])
  const prevTurn = useRef<number | null>(null)
  const prevPhase = useRef<LudoState['phase'] | null>(null)
  const nextId = useRef(1)
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())
  const [banner, setBanner] = useState<Banner | null>(null)
  const [callouts, setCallouts] = useState<ShownCallout[]>([])
  const [party, setParty] = useState<Party | null>(null)

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach(clearTimeout)
      pending.clear()
    }
  }, [])

  useEffect(() => {
    const later = (ms: number, fn: () => void) => {
      const t = setTimeout(() => {
        timers.current.delete(t)
        fn()
      }, ms)
      timers.current.add(t)
    }
    // Older or repeated snapshots never replay effects.
    if (seen.current !== null && state.moveCount <= seen.current) return
    const first = seen.current === null
    seen.current = state.moveCount
    const before = prevLog.current
    const turnBefore = prevTurn.current
    const phaseBefore = prevPhase.current
    prevLog.current = state.log
    prevTurn.current = state.turn
    prevPhase.current = state.phase
    if (first) return

    const colorOf = (u: string) => infos.find((i) => i.seat.username === u)?.color ?? '#f5c842'
    const fresh = newEvents(before, state.log)
    const callout = calloutFor(fresh, nameOf, me)
    if (callout) {
      const id = nextId.current++
      setCallouts((cur) => [...cur, { ...callout, id, color: colorOf(callout.user) }].slice(-MAX_CALLOUTS))
      later(CALLOUT_MS, () => setCallouts((cur) => cur.filter((c) => c.id !== id)))
    }

    if (state.phase === 'over' && phaseBefore !== 'over') {
      const winner = state.winner ? infos.find((i) => i.seat.username === state.winner) : undefined
      const id = nextId.current++
      const text = !winner ? 'Ván đấu kết thúc' : winner.seat.username === me ? 'Bạn đã chiến thắng!' : `${winner.name} chiến thắng!`
      setParty({ id, text, color: winner?.color ?? '#f5c842' })
      later(PARTY_MS, () => setParty((cur) => (cur?.id === id ? null : cur)))
      return
    }

    if (state.phase !== 'over' && turnBefore !== state.turn) {
      const turn = infos[state.turn]
      if (!turn) return
      const mine = turn.seat.username === me
      const id = nextId.current++
      setBanner({ id, text: mine ? 'Lượt của bạn!' : `Lượt của ${turn.name}`, color: turn.color, mine })
      later(BANNER_MS, () => setBanner((cur) => (cur?.id === id ? null : cur)))
    }
  }, [state, infos, me, nameOf])

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {banner && (
        <div key={banner.id} className={reduced ? 'ludo-fade-hold ludo-banner' : 'ludo-banner ludo-banner-sweep'} style={{ '--c': banner.color } as CSSProperties}>
          <div className="ludo-banner-band" />
          <span className={banner.mine ? 'ludo-banner-text text-[#f5c842]' : 'ludo-banner-text'}>{banner.text}</span>
        </div>
      )}

      <div className="absolute inset-x-0 top-14 flex flex-col items-center gap-2 px-3">
        {callouts.map((c) => (
          <div
            key={c.id}
            className={`${reduced ? 'ludo-fade-hold' : 'ludo-callout'} ludo-tone-${c.tone} flex max-w-sm items-center gap-2.5 rounded-2xl border px-3.5 py-2 shadow-2xl backdrop-blur`}
          >
            <span className="size-3 shrink-0 rounded-full ring-2 ring-white/80" style={{ backgroundColor: c.color }} />
            <span className="min-w-0">
              <span className="block font-display text-base font-black leading-tight tracking-wide">{c.title}</span>
              <span className="block truncate text-xs opacity-90">{c.detail}</span>
            </span>
          </div>
        ))}
      </div>

      {party && (
        <div key={party.id} className="absolute inset-0">
          {!reduced &&
            CONFETTI.map((p, i) => (
              <span
                key={i}
                className="ludo-confetti"
                style={
                  {
                    left: `${p.left}%`,
                    width: p.w,
                    height: p.round ? p.w : p.h,
                    borderRadius: p.round ? '50%' : 2,
                    backgroundColor: p.color,
                    animationDelay: `${p.delay}s`,
                    animationDuration: `${p.duration}s`,
                    '--drift': `${p.drift}px`,
                    '--spin': `${p.spin}deg`,
                  } as CSSProperties
                }
              />
            ))}
          <div className="absolute inset-x-0 top-[30%] flex justify-center px-4">
            <div className={reduced ? 'ludo-fade-hold' : 'ludo-victory'} style={{ '--c': party.color } as CSSProperties}>
              <span className="ludo-victory-crown">★</span>
              <span className="ludo-victory-text">{party.text}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
