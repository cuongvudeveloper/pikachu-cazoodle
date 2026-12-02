// Finish effects (position-driven) and the kick ("đá") effect (driven by useKickSequence).
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { LUDO_HOME_START, LUDO_STABLE, type LudoState } from '../../../shared/games/ludo/types'
import { positionPoint, type Point } from './geometry'
import { KICK_IMPACT_S, kickStyle, type ActiveKick } from './kick'
import type { SeatInfo } from './seats'
import { horseKey } from './useTokenWalk'

export type Fx = { id: number; kind: 'finish' | 'enter'; at: Point; color: string; label?: string }

const FX_LIFETIME_MS = 1200

/** Compare consecutive states and emit an effect for each horse reaching the finish. */
export function useBoardFx(state: LudoState, infos: SeatInfo[], viewSeat: number, enabled: boolean): Fx[] {
  const prev = useRef<Record<string, number> | null>(null)
  const seenCount = useRef(-1)
  const nextId = useRef(1)
  // Removal timers live outside the effect so a state change mid-animation never strands an overlay.
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())
  const [fx, setFx] = useState<Fx[]>([])

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach(clearTimeout)
      pending.clear()
    }
  }, [])

  useEffect(() => {
    // An older snapshot arriving after a newer one must not replay or rewind effects.
    if (state.moveCount < seenCount.current) return
    seenCount.current = state.moveCount
    const now: Record<string, number> = {}
    for (const s of state.seats) s.horses.forEach((p, h) => (now[horseKey(s.seat, h)] = p))
    const before = prev.current
    prev.current = now
    if (!before || !enabled) return

    const fresh: Fx[] = []
    for (const s of state.seats) {
      const info = infos.find((i) => i.seat.seat === s.seat)
      s.horses.forEach((pos, h) => {
        const was = before[horseKey(s.seat, h)]
        if (was === undefined || was === pos) return
        if (!info) return
        const at = positionPoint(s.seat, pos, h, viewSeat)
        if (pos >= LUDO_HOME_START && pos > was) {
          fresh.push({ id: nextId.current++, kind: 'finish', at, color: info.color, label: `Bậc ${pos - LUDO_HOME_START + 1}` })
        } else if (was === LUDO_STABLE && pos >= 0) {
          fresh.push({ id: nextId.current++, kind: 'enter', at, color: info.color })
        }
      })
    }
    if (fresh.length === 0) return
    setFx((cur) => [...cur, ...fresh])
    const ids = new Set(fresh.map((f) => f.id))
    const t = setTimeout(() => {
      timers.current.delete(t)
      setFx((cur) => cur.filter((f) => !ids.has(f.id)))
    }, FX_LIFETIME_MS)
    timers.current.add(t)
  }, [state, infos, viewSeat, enabled])

  return enabled ? fx : []
}

function vars(v: Record<string, string>): CSSProperties {
  return v as CSSProperties
}

const SPARKS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2
  const r = i % 2 ? 1.1 : 1.6
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r }
})

/** Where the projectile starts: the square the attacker stepped from (or a short way above it). */
function projectileOrigin(kick: ActiveKick['kick'], at: Point, viewSeat: number): Point {
  const prev = kick.to - kick.dir
  if (kick.from >= 0 && prev >= 0) {
    const p = positionPoint(kick.attackerSeat, prev, kick.attackerHorse, viewSeat)
    if (p.x !== at.x || p.y !== at.y) return p
  }
  return { x: at.x, y: at.y - 1.6 }
}

/** Impact flash, red kick ring, projectile of the attacker's character and the "ĐÁ!" pop-up. */
function KickFx({ active, viewSeat }: { active: ActiveKick; viewSeat: number }) {
  const { kick, reduced } = active
  const at = positionPoint(kick.attackerSeat, kick.to, kick.attackerHorse, viewSeat)
  const text = (
    <text
      className={reduced ? 'ludo-fade' : 'ludo-pop'}
      y={-0.9}
      textAnchor="middle"
      fontSize={0.78}
      fontWeight={900}
      fill="#fff6d6"
      stroke="#b4122f"
      strokeWidth={0.14}
      paintOrder="stroke"
      style={{ animationDelay: reduced ? '0s' : `${KICK_IMPACT_S}s` }}
    >
      ĐÁ!
    </text>
  )
  if (reduced) {
    return (
      <g transform={`translate(${at.x} ${at.y})`} pointerEvents="none">
        <circle className="ludo-fade" r={0.8} fill="#fff6d6" fillOpacity={0.7} />
        {text}
      </g>
    )
  }
  const from = projectileOrigin(kick, at, viewSeat)
  const dx = from.x - at.x
  const dy = from.y - at.y
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 180
  const style = kickStyle(kick.effect, kick.characterId)
  const fly = { '--dx': `${dx}px`, '--dy': `${dy}px` }
  const delay = `${KICK_IMPACT_S}s`
  return (
    <g transform={`translate(${at.x} ${at.y})`} pointerEvents="none">
      {style === 'ball' && (
        <g className="ludo-fly" style={vars(fly)}>
          <circle r={0.22} fill="#f8f3e8" stroke="#0d1020" strokeWidth={0.05} />
          <path d="M-0.22 0H0.22M0 -0.22V0.22" stroke="#0d1020" strokeWidth={0.05} />
        </g>
      )}
      {style === 'rocket' && (
        <g className="ludo-fly" style={vars(fly)}>
          <g transform={`rotate(${angle})`}>
            <path d="M-0.55 0L-0.9 -0.1M-0.55 0L-1 0M-0.55 0L-0.9 0.1" stroke="#c9c2b5" strokeWidth={0.12} strokeLinecap="round" opacity={0.7} />
            <path d="M-0.3 0L-0.05 -0.1H0.22L0.34 0L0.22 0.1H-0.05Z" fill="#f8f3e8" stroke="#0d1020" strokeWidth={0.03} />
            <path d="M-0.3 0L-0.5 -0.08V0.08Z" fill="#f2b84b" />
          </g>
        </g>
      )}
      {style === 'skill' && (
        <g className="ludo-fly" style={vars(fly)}>
          <circle r={0.5} fill={kick.color} opacity={0.3} />
          <circle r={0.3} fill={kick.color} opacity={0.6} />
          <circle r={0.14} fill="#fff" />
        </g>
      )}
      {style === 'charge' && (
        <g className="ludo-dash" style={vars(fly)}>
          <line x1={0} y1={0} x2={dx} y2={dy} stroke="#fff6d6" strokeWidth={0.16} strokeLinecap="round" strokeDasharray="0.35 0.25" />
        </g>
      )}
      <circle className="ludo-flash" r={0.9} fill="#fff6d6" style={{ animationDelay: delay }} />
      <circle className="ludo-ring" r={0.5} fill="none" stroke="#e11d48" strokeWidth={0.16} style={{ animationDelay: delay }} />
      <circle className="ludo-ring" r={0.3} fill="none" stroke="#f8f3e8" strokeWidth={0.06} style={{ animationDelay: delay }} />
      {SPARKS.map((b, i) => (
        <circle key={i} className="ludo-burst" r={0.08} fill={i % 2 ? '#ffd166' : kick.color} style={vars({ '--dx': `${b.dx}px`, '--dy': `${b.dy}px`, animationDelay: delay })} />
      ))}
      {text}
    </g>
  )
}

const BURST = [0, 60, 120, 180, 240, 300].map((deg) => ({ dx: Math.cos((deg * Math.PI) / 180) * 0.9, dy: Math.sin((deg * Math.PI) / 180) * 0.9 }))

function FinishFx({ fx }: { fx: Fx }) {
  return (
    <g transform={`translate(${fx.at.x} ${fx.at.y})`} pointerEvents="none">
      <circle className="ludo-ring" r={0.45} fill="none" stroke="#f0d28a" strokeWidth={0.1} />
      {BURST.map((b, i) => (
        <circle key={i} className="ludo-burst" r={0.09} fill={i % 2 ? '#f0d28a' : fx.color} style={vars({ '--dx': `${b.dx}px`, '--dy': `${b.dy}px` })} />
      ))}
      {fx.label && (
        <text className="ludo-rise" y={-0.7} textAnchor="middle" fontSize={0.42} fontWeight={900} fill="#fff6d6" stroke="#7a5a14" strokeWidth={0.1} paintOrder="stroke">
          {fx.label}
        </text>
      )}
    </g>
  )
}

/** A horse leaving its stable: a coloured shock ring and dust puffs on the start square. */
function EnterFx({ fx }: { fx: Fx }) {
  return (
    <g transform={`translate(${fx.at.x} ${fx.at.y})`} pointerEvents="none">
      <circle className="ludo-flash" r={0.7} fill={fx.color} fillOpacity={0.5} />
      <circle className="ludo-ring" r={0.5} fill="none" stroke={fx.color} strokeWidth={0.14} />
      {SPARKS.map((b, i) => (
        <circle key={i} className="ludo-burst" r={0.07} fill={i % 2 ? '#fffaf0' : fx.color} style={vars({ '--dx': `${b.dx * 0.6}px`, '--dy': `${b.dy * 0.6}px` })} />
      ))}
    </g>
  )
}

export function BoardFxLayer({ fx, kick, viewSeat }: { fx: Fx[]; kick: ActiveKick | null; viewSeat: number }) {
  return (
    <g aria-hidden="true">
      {fx.map((f) => (f.kind === 'enter' ? <EnterFx key={f.id} fx={f} /> : <FinishFx key={f.id} fx={f} />))}
      {kick && <KickFx key={kick.kick.id} active={kick} viewSeat={viewSeat} />}
    </g>
  )
}
