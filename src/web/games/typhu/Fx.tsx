// Screen-level effects of the Cờ tỷ phú match, in the style of the Ludo match (../ludo/MatchFx):
// the turn banner, a callout for notable events (rent, purchases, jail...), the victory confetti,
// plus this game's keyframes (token hop, house pop, money float, the wooden board frame). The
// overlay is aria-hidden: the live region in Match announces events. The banner and confetti use
// the ludo- classes from ../ludo/LudoStyles, which Match mounts too.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { TyphuEvent, TyphuState } from '../../../shared/games/typhu/types'
import { newEvents } from '../ludo/announce'
import { calloutFor, type TyphuCallout } from './motion'
import type { PlayerInfo } from './model'

const CSS = `
.typhu-frame { padding: 1.6%; border-radius: 1rem; background: linear-gradient(135deg, #8a5a33, #5a3420 45%, #7a4a2a); box-shadow: 0 18px 40px rgba(0,0,0,0.45), inset 0 0 0 2px #d9a93a, inset 0 0 0 5px rgba(0,0,0,0.25); }
.typhu-frame > div { border-radius: 0.4rem; overflow: hidden; box-shadow: 0 0 0 2px #d9a93a; }
.typhu-cash-float { position: absolute; right: 0.25rem; top: -0.4rem; font-weight: 800; font-size: 0.8rem; pointer-events: none; text-shadow: 0 1px 2px rgba(0,0,0,0.6); }
@media (prefers-reduced-motion: no-preference) {
  .typhu-hop { display: inline-block; animation: typhu-hop 190ms ease-out both; }
  .typhu-drop { display: inline-block; animation: typhu-drop 650ms cubic-bezier(.3,1.4,.5,1) both; }
  .typhu-active { animation: typhu-bob 1.4s ease-in-out infinite; }
  .typhu-pop { animation: typhu-pop 0.45s cubic-bezier(.2,1.6,.4,1) both; }
  .typhu-card-in { animation: typhu-card-in 0.7s cubic-bezier(.2,1.2,.4,1) both; }
  .typhu-cash-float { animation: typhu-float 1.6s ease-out both; }
  .typhu-cash-flash { animation: typhu-flash 0.9s ease-out; }
  .typhu-frame { animation: ludo-board-in 0.7s cubic-bezier(.2,1.2,.4,1) both; }
}
.typhu-cash-float { opacity: 0; }
@keyframes typhu-hop { 0% { transform: translateY(0) scale(1); } 45% { transform: translateY(-55%) scale(0.95, 1.08); } 85% { transform: translateY(0) scale(1.12, 0.88); } 100% { transform: none; } }
@keyframes typhu-drop { 0% { transform: translateY(-180%) scale(1.6) rotate(-200deg); opacity: 0; } 60% { opacity: 1; } 100% { transform: none; opacity: 1; } }
@keyframes typhu-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-18%); } }
@keyframes typhu-pop { 0% { transform: translateY(-120%) scale(0.2); opacity: 0; } 70% { transform: translateY(0) scale(1.3); opacity: 1; } 100% { transform: none; opacity: 1; } }
@keyframes typhu-card-in { 0% { transform: perspective(500px) rotateY(90deg) scale(0.7); opacity: 0; } 60% { transform: perspective(500px) rotateY(-10deg) scale(1.05); opacity: 1; } 100% { transform: none; opacity: 1; } }
@keyframes typhu-float { 0% { transform: translateY(6px); opacity: 0; } 15% { transform: translateY(0); opacity: 1; } 75% { opacity: 1; } 100% { transform: translateY(-18px); opacity: 0; } }
@keyframes typhu-flash { 0% { background-color: rgba(245,200,66,0.45); } 100% { background-color: transparent; } }
`

export function TyphuStyles() {
  return <style>{CSS}</style>
}

const BANNER_MS = 1500
const CALLOUT_MS = 2400
const PARTY_MS = 4200
const MAX_CALLOUTS = 3

/** Deterministic pseudo-random numbers so render stays pure. */
function seeded(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

const CONFETTI_COLORS = ['#f5c842', '#1f9d55', '#3a86ff', '#e11d48', '#fbeee6', '#f08a24']
const CONFETTI = Array.from({ length: 90 }, (_, i) => ({
  left: seeded(i + 1) * 100,
  delay: seeded(i + 101) * 0.9,
  duration: 2.2 + seeded(i + 201) * 1.6,
  drift: (seeded(i + 301) - 0.5) * 220,
  spin: 360 + seeded(i + 401) * 900,
  w: 6 + seeded(i + 501) * 6,
  h: 8 + seeded(i + 601) * 10,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  // every fourth piece is a banknote
  bill: i % 4 === 0,
}))

interface Banner {
  id: number
  text: string
  color: string
  mine: boolean
}
interface ShownCallout extends TyphuCallout {
  id: number
  color: string
}
interface Party {
  id: number
  text: string
  color: string
}

interface FxProps {
  state: TyphuState
  infos: PlayerInfo[]
  me: string | null
  reduced: boolean
  nameOf: (u: string) => string
}

/** Watches each displayed state and plays the matching overlay. */
export function TyphuFx({ state, infos, me, reduced, nameOf }: FxProps) {
  const seen = useRef<number | null>(null)
  const prevLog = useRef<TyphuEvent[]>([])
  const prevTurn = useRef<number | null>(null)
  const prevPhase = useRef<TyphuState['phase'] | null>(null)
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

    const colorOf = (u: string) => infos.find((i) => i.player.username === u)?.color ?? '#f5c842'
    const callout = calloutFor(newEvents(before, state.log), nameOf, me)
    if (callout) {
      const id = nextId.current++
      setCallouts((cur) => [...cur, { ...callout, id, color: colorOf(callout.user) }].slice(-MAX_CALLOUTS))
      later(CALLOUT_MS, () => setCallouts((cur) => cur.filter((c) => c.id !== id)))
    }

    if (state.phase === 'over' && phaseBefore !== 'over') {
      const winner = state.winner ? infos.find((i) => i.player.username === state.winner) : undefined
      const id = nextId.current++
      const text = !winner ? 'Trận đã kết thúc' : winner.player.username === me ? 'Bạn là tỷ phú!' : `${winner.name} là tỷ phú!`
      setParty({ id, text, color: winner?.color ?? '#f5c842' })
      later(PARTY_MS, () => setParty((cur) => (cur?.id === id ? null : cur)))
      return
    }

    if (state.phase !== 'over' && turnBefore !== state.turn) {
      const turn = infos[state.turn]
      if (!turn) return
      const mine = turn.player.username === me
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
          <div key={c.id} className={`${reduced ? 'ludo-fade-hold' : 'ludo-callout'} ludo-tone-${c.tone} flex max-w-sm items-center gap-2.5 rounded-2xl border px-3.5 py-2 shadow-2xl backdrop-blur`}>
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
                    width: p.bill ? p.w * 2.4 : p.w,
                    height: p.bill ? p.w * 1.2 : p.h,
                    borderRadius: 2,
                    backgroundColor: p.bill ? '#7fbf7f' : p.color,
                    border: p.bill ? '1px solid #2f6f3f' : undefined,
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
              <span className="ludo-victory-crown">💰</span>
              <span className="ludo-victory-text">{party.text}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
