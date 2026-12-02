import { memo, useMemo, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { LUDO_HOME_START, LUDO_QUARTER, LUDO_STABLE, LUDO_TRACK_LENGTH, type LudoState } from '../../../shared/games/ludo/types'
import { BoardFxLayer, useBoardFx } from './BoardFx'
import { KICK_IMPACT_S, KICK_STAGGER_S, type ActiveKick } from './kick'
import {
  HOME_LEN,
  centerTriangle,
  homeCell,
  positionPoint,
  ringCell,
  ringDirection,
  spotKey,
  stableBlock,
  type Point,
} from './geometry'
import type { BoardMove } from './moves'
import { HorsePiece } from './HorsePiece'
import { seatScore, textOn, type SeatInfo } from './seats'
import { horseKey, useTokenWalk } from './useTokenWalk'

const STACK_OFFSETS: Record<number, Point[]> = {
  1: [{ x: 0, y: 0 }],
  2: [{ x: -0.2, y: 0 }, { x: 0.2, y: 0 }],
  3: [{ x: -0.2, y: 0.14 }, { x: 0.2, y: 0.14 }, { x: 0, y: -0.2 }],
  4: [{ x: -0.2, y: -0.2 }, { x: 0.2, y: -0.2 }, { x: -0.2, y: 0.2 }, { x: 0.2, y: 0.2 }],
}
const STACK_SCALE: Record<number, number> = { 1: 1, 2: 0.74, 3: 0.6, 4: 0.58 }

const BRASS_DARK = '#b98a2e'
const BRASS = '#f5c842'
const INK = '#2b2418'
const UNUSED = '#8a7a66'

interface TokenModel {
  key: string
  seatNo: number
  horse: number
  info: SeatInfo
  pos: number
  at: Point
  scale: number
  stacked: number
}

export interface BoardProps {
  state: LudoState
  infos: SeatInfo[]
  /** Seat number whose point of view the board shows (bottom-left stable). */
  viewSeat: number
  /** Moves I can play right now (empty when it is not my turn). */
  legalMoves: BoardMove[]
  /** True while an action is being sent. */
  busy: boolean
  reducedMotion: boolean
  /** Victims keep these squares until the capturing horse has arrived. */
  held?: Record<string, number> | null
  /** The kick ("đá") being played, if any. */
  kick?: ActiveKick | null
  onMove: (key: string) => void
}

/** The victim flies from the square it was kicked off to its slot in a spinning arc. */
function KnockFlight({ from, to, delay, children }: { from: Point; to: Point; delay: number; children: ReactNode }) {
  const vars = { '--dx': `${from.x - to.x}px`, '--dy': `${from.y - to.y}px`, '--delay': `${delay}s` } as CSSProperties
  return (
    <g className="ludo-knock-xy" style={vars}>
      <g className="ludo-knock-hop" style={vars}>
        {children}
      </g>
    </g>
  )
}

/** Short forward lunge of the attacker along its direction of travel. */
function lungeVars(dir: 1 | -1, seat: number, to: number, horse: number, viewSeat: number): CSSProperties {
  const a = positionPoint(seat, to - dir, horse, viewSeat)
  const b = positionPoint(seat, to, horse, viewSeat)
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { '--lx': `${((b.x - a.x) / len) * 0.35}px`, '--ly': `${((b.y - a.y) / len) * 0.35}px` } as CSSProperties
}

function tokenLabel(t: TokenModel, movable: boolean, hint: string | null): string {
  const where = t.pos === LUDO_STABLE ? 'trong chuồng' : t.pos >= LUDO_HOME_START ? `ở bậc ${t.pos - LUDO_HOME_START + 1} chuồng đích` : 'đang trên bàn cờ'
  const action = movable ? `, có thể đi${hint ? ` (${hint})` : ''}` : ''
  return `Ngựa ${t.horse + 1} của ${t.info.name}, ${where}${action}`
}

/** Memoised: the match re-renders every second for its clock, the board only when its props change. */
export const Board = memo(function Board({ state, infos, viewSeat, legalMoves, busy, reducedMotion, held = null, kick = null, onMove }: BoardProps) {
  const walk = useTokenWalk(state, reducedMotion)
  const walking = walk.walking
  const shown = useMemo(() => (held ? { ...walk.shown, ...held } : walk.shown), [walk.shown, held])
  const victims = useMemo(() => {
    const m = new Map<string, { index: number; fromPos: number }>()
    if (kick && !kick.reduced) kick.kick.victims.forEach((v, index) => m.set(horseKey(v.seat, v.horse), { index, fromPos: v.fromPos }))
    return m
  }, [kick])
  const fx = useBoardFx(state, infos, viewSeat, !reducedMotion)
  const turnInfo = infos[state.turn]
  const interactive = legalMoves.length > 0 && !busy
  const [selected, setSelected] = useState<number | null>(null)
  const focus = selected !== null && legalMoves.some((m) => m.horse === selected) ? selected : null

  const tokens = useMemo(() => {
    const raw = infos.flatMap((info) =>
      info.seat.horses.map((_, horse) => {
        const pos = shown[horseKey(info.seat.seat, horse)] ?? info.seat.horses[horse]
        return { info, horse, pos, seatNo: info.seat.seat, spot: spotKey(info.seat.seat, pos, horse, viewSeat) }
      }),
    )
    const groups = new Map<string, number>()
    for (const t of raw) groups.set(t.spot, (groups.get(t.spot) ?? 0) + 1)
    const seen = new Map<string, number>()
    const models: TokenModel[] = raw.map((t) => {
      const n = Math.min(groups.get(t.spot) ?? 1, 4)
      const i = seen.get(t.spot) ?? 0
      seen.set(t.spot, i + 1)
      const base = positionPoint(t.seatNo, t.pos, t.horse, viewSeat)
      const off = STACK_OFFSETS[n][Math.min(i, n - 1)]
      return {
        key: horseKey(t.seatNo, t.horse),
        seatNo: t.seatNo,
        horse: t.horse,
        info: t.info,
        pos: t.pos,
        at: { x: base.x + off.x, y: base.y + off.y },
        scale: STACK_SCALE[n],
        stacked: n,
      }
    })
    // Active player's horses on top of other stacks; walking horses on top of everything.
    const rank = (m: TokenModel) => Number(m.info.idx === state.turn) + (walking.has(m.key) ? 2 : 0) + (victims.has(m.key) ? 3 : 0)
    return models.sort((a, b) => rank(a) - rank(b))
  }, [infos, shown, viewSeat, state.turn, walking, victims])

  const movesOf = (horse: number): BoardMove[] => legalMoves.filter((m) => m.horse === horse)

  // One target per landing square and die (several stable horses share the same exit square).
  const targets = useMemo(() => {
    const out: { move: BoardMove; at: Point }[] = []
    if (!turnInfo) return out
    const seen = new Set<string>()
    for (const m of legalMoves) {
      if (focus !== null && m.horse !== focus) continue
      const id = `${m.move.to}:${m.move.dir}:${m.move.die}`
      if (seen.has(id)) continue
      seen.add(id)
      out.push({ move: m, at: positionPoint(turnInfo.seat.seat, m.move.to, m.horse, viewSeat) })
    }
    return out
  }, [legalMoves, turnInfo, viewSeat, focus])

  const clickHorse = (horse: number) => {
    const moves = movesOf(horse)
    if (moves.length === 1) onMove(moves[0].key)
    else if (moves.length > 1) setSelected(focus === horse ? null : horse)
  }

  const seatInfoByNo = (seatNo: number) => infos.find((i) => i.seat.seat === seatNo)

  const press = (e: KeyboardEvent, act: () => void) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      act()
    }
  }

  return (
    <svg viewBox="-0.3 -0.3 15.6 15.6" className="ludo-svg block h-full w-full select-none" role="group" aria-label="Bàn cờ cá ngựa" preserveAspectRatio="xMidYMid meet">
      <defs>
        <filter id="ludo-shadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="0.8" stdDeviation="0.8" floodOpacity="0.45" />
        </filter>
        <linearGradient id="ludo-wood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7a4424" />
          <stop offset="0.5" stopColor="#5a2f17" />
          <stop offset="1" stopColor="#3d1f0f" />
        </linearGradient>
        <radialGradient id="ludo-paper" cx="0.5" cy="0.45" r="0.75">
          <stop offset="0" stopColor="#fbf4e2" />
          <stop offset="1" stopColor="#e6d8b8" />
        </radialGradient>
        <radialGradient id="ludo-gloss" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={-0.3} y={-0.3} width={15.6} height={15.6} rx={1} fill="url(#ludo-wood)" filter="url(#ludo-shadow)" />
      <rect x={-0.2} y={-0.2} width={15.4} height={15.4} rx={0.8} fill="none" stroke={BRASS} strokeWidth={0.06} strokeOpacity={0.8} />
      <rect x={0} y={0} width={15} height={15} rx={0.3} fill="url(#ludo-paper)" stroke={BRASS_DARK} strokeWidth={0.05} />
      <rect x={0.05} y={0.05} width={14.9} height={14.9} rx={0.25} fill="none" stroke="#000" strokeOpacity={0.12} strokeWidth={0.1} />

      {/* Stables */}
      {[0, 1, 2, 3].map((seatNo) => {
        const block = stableBlock(seatNo, viewSeat)
        const info = seatInfoByNo(seatNo)
        const color = info?.color ?? UNUSED
        const active = info !== undefined && info.idx === state.turn && state.phase !== 'over'
        const label = info ? `${info.name.length > 12 ? `${info.name.slice(0, 11)}…` : info.name} · ${seatScore(info.seat).home} điểm` : null
        return (
          <g key={`stable-${seatNo}`} opacity={info?.seat.eliminated ? 0.5 : 1}>
            <rect
              className={active ? 'ludo-stable-active' : undefined}
              x={block.col + 0.2}
              y={block.row + 0.2}
              width={block.size - 0.4}
              height={block.size - 0.4}
              rx={0.7}
              fill={color}
              fillOpacity={info ? 0.22 : 0.08}
              stroke={color}
              strokeWidth={active ? 0.26 : 0.16}
            />
            <rect x={block.col + 0.65} y={block.row + 0.65} width={block.size - 1.3} height={block.size - 1.3} rx={0.5} fill="none" stroke={color} strokeOpacity={0.45} strokeWidth={0.06} strokeDasharray="0.2 0.15" />
            {[0, 1, 2, 3].map((h) => {
              const p = positionPoint(seatNo, LUDO_STABLE, h, viewSeat)
              return <circle key={h} cx={p.x} cy={p.y} r={0.62} fill="#000" fillOpacity={0.12} stroke={color} strokeOpacity={0.5} strokeWidth={0.06} />
            })}
            {label && info && (() => {
              const textW = label.length * 0.25
              const pillW = info.badge.length * 0.24 + 0.5
              const total = pillW + 0.15 + textW
              const x0 = block.col + block.size / 2 - total / 2
              return (
                <g>
                  <rect x={x0} y={block.row + 0.72} width={pillW} height={0.62} rx={0.31} fill={color} stroke="#fff" strokeWidth={0.05} />
                  <text x={x0 + pillW / 2} y={block.row + 1.17} textAnchor="middle" fontSize={0.34} fontWeight={800} fill={textOn(color)}>
                    {info.badge}
                  </text>
                  <text x={x0 + pillW + 0.15} y={block.row + 1.15} textAnchor="start" fontSize={0.42} fontWeight={800} fill={INK}>
                    {label}
                  </text>
                </g>
              )
            })()}
          </g>
        )
      })}

      {/* Track: 56 squares, 14 per quarter */}
      {Array.from({ length: LUDO_TRACK_LENGTH }, (_, abs) => {
        const cell = ringCell(abs, viewSeat)
        const local = abs % LUDO_QUARTER
        const quarter = Math.floor(abs / LUDO_QUARTER)
        const start = local === 0
        const gate = local === LUDO_QUARTER - 1
        // The gate square is coloured for the seat whose home column it opens.
        const ownerNo = gate ? (quarter + 1) % 4 : quarter
        const color = seatInfoByNo(ownerNo)?.color ?? UNUSED
        const x = cell.col + 0.5
        const y = cell.row + 0.5
        const dir = ringDirection(abs, viewSeat)
        if (start) {
          return (
            <g key={abs}>
              <circle cx={x} cy={y} r={0.45} fill={color} stroke="#fff" strokeWidth={0.07} />
              <path d="M-0.26 -0.24 L0.26 0 L-0.26 0.24 Z" fill="#fff" transform={`translate(${x} ${y}) rotate(${(Math.atan2(dir.y, dir.x) * 180) / Math.PI})`} pointerEvents="none" />
              <title>Ô xuất chuồng</title>
            </g>
          )
        }
        if (gate) {
          return (
            <g key={abs}>
              <circle cx={x} cy={y} r={0.45} fill={color} fillOpacity={0.75} stroke={color} strokeWidth={0.06} />
              <circle cx={x} cy={y} r={0.22} fill="#fff" fillOpacity={0.85} />
              <title>Cửa chuồng đích</title>
            </g>
          )
        }
        return (
          <g key={abs}>
            <circle cx={x} cy={y + 0.06} r={0.43} fill="#000" fillOpacity={0.16} />
            <circle cx={x} cy={y} r={0.43} fill="#fffaf0" stroke={color} strokeWidth={0.11} strokeOpacity={0.85} />
            <circle cx={x} cy={y} r={0.36} fill="url(#ludo-gloss)" />
          </g>
        )
      })}

      {/* Home columns, numbered */}
      {[0, 1, 2, 3].map((seatNo) => {
        const info = seatInfoByNo(seatNo)
        const color = info?.color ?? UNUSED
        return (
          <g key={`home-${seatNo}`}>
            {Array.from({ length: HOME_LEN }, (_, slot) => {
              const cell = homeCell(seatNo, slot, viewSeat)
              return (
                <g key={slot}>
                  <rect x={cell.col + 0.06} y={cell.row + 0.06} width={0.88} height={0.88} rx={0.16} fill={color} fillOpacity={info ? 0.55 : 0.2} stroke={color} strokeWidth={0.06} />
                  <text x={cell.col + 0.5} y={cell.row + 0.7} textAnchor="middle" fontSize={0.54} fontWeight={800} fill="#fff">
                    {slot + 1}
                  </text>
                </g>
              )
            })}
          </g>
        )
      })}

      {/* Centre: four triangles, one per home column; the active player's one breathes */}
      <g>
        {turnInfo && state.phase !== 'over' && (
          <circle className="ludo-centre-glow" cx={7.5} cy={7.5} r={0.78} fill="none" stroke={turnInfo.color} strokeWidth={0.08} strokeDasharray="0.18 0.14" strokeOpacity={0.9} pointerEvents="none" />
        )}
        {[0, 1, 2, 3].map((seatNo) => {
          const info = seatInfoByNo(seatNo)
          const active = !!info && info.idx === state.turn && state.phase !== 'over'
          return (
            <polygon
              key={seatNo}
              className={active ? 'ludo-tri-active' : undefined}
              points={centerTriangle(seatNo, viewSeat)}
              fill={info?.color ?? UNUSED}
              fillOpacity={info ? 1 : 0.35}
              stroke="#fffaf0"
              strokeWidth={0.05}
              strokeLinejoin="round"
            />
          )
        })}
      </g>

      {/* Targets of the horses that can move */}
      {interactive &&
        targets.map(({ move, at }) => {
          const play = () => onMove(move.key)
          return (
            <g
              key={`target-${move.key}`}
              className="ludo-target"
              style={{ cursor: 'pointer' }}
              role="button"
              tabIndex={0}
              aria-label={`Đi ngựa ${move.horse + 1} tới đây (${move.label})`}
              onClick={play}
              onKeyDown={(e) => press(e, play)}
            >
              <circle className="ludo-target-ring" cx={at.x} cy={at.y} r={0.54} fill={BRASS} fillOpacity={0.35} stroke={move.capture ? '#e11d48' : BRASS_DARK} strokeWidth={0.1} strokeDasharray="0.2 0.1" />
              <text x={at.x} y={at.y < 1.2 ? at.y + 1.05 : at.y - 0.68} textAnchor="middle" fontSize={0.4} fontWeight={800} fill={move.capture ? '#be123c' : '#7a5a14'}>
                {move.label}
              </text>
            </g>
          )
        })}

      {/* Tokens */}
      {tokens.map((t) => {
        const own = movesOf(t.horse)
        const movable = interactive && t.info.idx === state.turn && own.length > 0
        const label = own.length === 1 ? own[0].label : null
        const isWalking = walking.has(t.key)
        const victim = victims.get(t.key)
        const isAttacker = !!kick && !kick.reduced && kick.kick.attackerSeat === t.seatNo && kick.kick.attackerHorse === t.horse
        const common = {
          className: victim ? 'ludo-token ludo-flying' : 'ludo-token',
          style: { transform: `translate(${t.at.x}px, ${t.at.y}px)`, cursor: movable ? 'pointer' : 'default', opacity: t.info.seat.eliminated ? 0.35 : 1 },
          'aria-label': tokenLabel(t, movable, label),
        }
        const body = (
          <g style={{ transform: `scale(${t.scale})` }}>
            {movable && <circle className="ludo-movable" r={0.64} fill="none" stroke={BRASS} strokeWidth={0.12} />}
            <circle className="ludo-focus" r={0.7} fill="none" stroke="#fff" strokeWidth={0.08} />
            <g transform={isWalking ? 'translate(0 -0.16) scale(1.12)' : undefined}>
              {victim ? (
                <KnockFlight from={positionPoint(t.seatNo, victim.fromPos, t.horse, viewSeat)} to={t.at} delay={KICK_IMPACT_S + victim.index * KICK_STAGGER_S}>
                  <HorsePiece color={t.info.color} />
                </KnockFlight>
              ) : isAttacker ? (
                <g className="ludo-lunge" style={lungeVars(kick.kick.dir, t.seatNo, kick.kick.to, t.horse, viewSeat)}>
                  <HorsePiece color={t.info.color} />
                </g>
              ) : isWalking ? (
                // Re-keyed on every square so the hop replays once per step.
                <g key={`hop-${t.pos}`} className="ludo-hop">
                  <HorsePiece color={t.info.color} />
                </g>
              ) : t.info.idx === state.turn && state.phase !== 'over' ? (
                <g className="ludo-bob" style={{ animationDelay: `${t.horse * -0.4}s` }}>
                  <HorsePiece color={t.info.color} />
                </g>
              ) : (
                <HorsePiece color={t.info.color} />
              )}
            </g>
            <title>{`${t.info.name} — ngựa ${t.horse + 1}`}</title>
          </g>
        )
        return movable ? (
          <g key={t.key} {...common} role="button" tabIndex={0} onClick={() => clickHorse(t.horse)} onKeyDown={(e) => press(e, () => clickHorse(t.horse))}>
            {body}
          </g>
        ) : (
          <g key={t.key} {...common} role="img">
            {body}
          </g>
        )
      })}

      <BoardFxLayer fx={fx} kick={kick} viewSeat={viewSeat} />
    </svg>
  )
})
