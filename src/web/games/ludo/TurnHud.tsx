import { useEffect, useRef, type CSSProperties } from 'react'
import { useSecondsLeft } from '../../ui/Countdown'
import { cx } from '../../lib/cx'
import { LUDO_MAX_EXTRA_TURNS, LUDO_WIN_PROGRESS, type LudoDie, type LudoState } from '../../../shared/games/ludo/types'
import { Dice } from './Dice'
import { RollIcon } from './icons'
import { textOn, type SeatInfo } from './seats'

export interface HudStatus {
  text: string
  tone: 'go' | 'wait' | 'over'
}

/** Status sentence: what to do now. */
export function hudStatus(state: LudoState, turn: SeatInfo | undefined, mine: SeatInfo | undefined, legalCount: number): HudStatus {
  if (state.phase === 'over') return { text: 'Trận đã kết thúc', tone: 'over' }
  if (!turn) return { text: 'Đang chờ…', tone: 'wait' }
  if (mine && mine.seat.eliminated) return { text: 'Bạn đã bị loại khỏi trận', tone: 'wait' }
  if (mine && mine.idx === turn.idx) {
    if (state.phase === 'roll') return { text: 'Đến lượt bạn — gieo xúc xắc!', tone: 'go' }
    return { text: legalCount > 0 ? 'Chọn ngựa để đi' : 'Không có nước đi', tone: 'go' }
  }
  return { text: mine ? 'Lượt đối thủ' : 'Đang xem trận', tone: 'wait' }
}

/** One-line "what to do now" tip for the viewer, or null when it is not their move. */
export function hudHint(state: LudoState, turn: SeatInfo | undefined, mine: SeatInfo | undefined, legalCount: number, allowPass = false): string | null {
  if (state.phase === 'over' || !turn || !mine || mine.seat.eliminated || mine.idx !== turn.idx) return null
  if (state.phase === 'roll') return 'Bấm nút Gieo hoặc nhấn phím Space để gieo xúc xắc.'
  if (allowPass && legalCount > 0) return 'Bấm vào ngựa đang sáng để đi, hoặc bấm Không đi (phím P) để bỏ lượt này.'
  if (legalCount === 1) return 'Chỉ có một nước đi, máy sẽ tự đi giúp bạn.'
  if (legalCount > 1) return 'Bấm vào ngựa đang sáng hoặc ô đích được đánh dấu. Phím 1–4 để đi nhanh ngựa có số tương ứng.'
  return null
}

/** 0..1: how close a seat is to winning (every horse on home step 3 or higher). */
export function seatProgress(horses: readonly number[]): number {
  const cap = LUDO_WIN_PROGRESS + 1
  const sum = horses.reduce((acc, pos) => acc + Math.min(Math.max(pos + 1, 0), cap), 0)
  return horses.length ? sum / (horses.length * cap) : 0
}

const RING_R = 9
const RING_LEN = 2 * Math.PI * RING_R

/** Countdown ring around the seconds left; shakes in the last five seconds. */
function TimerRing({ seconds, total }: { seconds: number; total: number }) {
  const urgent = seconds <= 5
  const frac = total > 0 ? Math.min(1, seconds / total) : 0
  return (
    <span role="timer" aria-label={`Còn ${seconds} giây`} className={cx('relative grid size-9 shrink-0 place-items-center', urgent && 'ludo-urgent')}>
      <svg viewBox="0 0 24 24" className="ludo-timer-ring absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx={12} cy={12} r={RING_R} fill="none" stroke="#5c1f28" strokeWidth={3} />
        <circle
          className="ludo-timer-arc"
          cx={12}
          cy={12}
          r={RING_R}
          fill="none"
          stroke={urgent ? '#fb7185' : '#f5c842'}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={RING_LEN}
          strokeDashoffset={RING_LEN * (1 - frac)}
        />
      </svg>
      <span className={cx('relative text-xs font-bold tabular-nums', urgent ? 'text-rose-300' : 'text-[#f5c842]')}>{seconds}</span>
    </span>
  )
}

/** One chip per player: badge, progress bar; the player to act glows. */
function PlayerStrip({ infos, turnIdx, over }: { infos: SeatInfo[]; turnIdx: number; over: boolean }) {
  return (
    <ul aria-label="Tiến độ người chơi" className="mb-2.5 flex gap-1.5">
      {infos.map((info) => {
        const active = !over && info.idx === turnIdx
        const pct = Math.round(seatProgress(info.seat.horses) * 100)
        return (
          <li
            key={info.idx}
            title={`${info.name}: ${pct}%`}
            className={cx('flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-black/30 py-0.5 pl-0.5 pr-2 transition', active && 'ludo-chip-active bg-black/50', info.seat.eliminated && 'opacity-40')}
            style={{ '--c': info.color } as CSSProperties}
          >
            <span
              className={cx('grid size-5 shrink-0 place-items-center rounded-full text-[9px] font-black ring-1 ring-white/70 transition-transform', active && 'scale-110')}
              style={{ backgroundColor: info.color, color: textOn(info.color) }}
            >
              {info.badge.slice(0, 2)}
            </span>
            <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/15">
              <span className="ludo-progress-fill block h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: info.color }} />
            </span>
          </li>
        )
      })}
    </ul>
  )
}

export interface TurnHudProps {
  state: LudoState
  infos: SeatInfo[]
  /** Time limit per action (seconds), the full length of the timer ring. */
  turnSeconds: number
  reducedMotion: boolean
  turn: SeatInfo | undefined
  mine: SeatInfo | undefined
  legalCount: number
  /** The latest roll (one entry per die) and the number of rolls seen (drives the tumble). */
  dice: LudoDie[]
  /** Dice of the room's setting (1 or 2), shown even before the first roll. */
  diceCount: number
  /** Draw the dice in the HUD (2D); in 3D they land on the table instead. */
  showDice: boolean
  spins: number
  canRoll: boolean
  busy: boolean
  now: () => number
  onRoll: () => void
  /** Room allows skipping a move; the button shows only when `canPass` (my move phase, idle board). */
  allowPass?: boolean
  canPass?: boolean
  onPass?: () => void
}

/** Small floating control: whose colour plays, status, turn timer, the roll button and (2D only) the dice. */
export function TurnHud({ state, infos, turnSeconds, reducedMotion, turn, mine, legalCount, dice, diceCount, showDice, spins, canRoll, busy, now, onRoll, allowPass = false, canPass = false, onPass }: TurnHudProps) {
  const seconds = useSecondsLeft(state.deadline, now)
  const status = hudStatus(state, turn, mine, legalCount)
  const hint = hudHint(state, turn, mine, legalCount, allowPass)
  const diceRef = useRef<HTMLDivElement>(null)

  // The dice jump while they tumble (Web Animations; skipped where unsupported or reduced).
  useEffect(() => {
    const el = diceRef.current
    if (!el || reducedMotion || spins === 0 || typeof el.animate !== 'function') return
    el.animate(
      [
        { transform: 'translateY(0) scale(1)' },
        { transform: 'translateY(-18px) scale(1.15)', offset: 0.35 },
        { transform: 'translateY(0) scale(0.92, 1.08)', offset: 0.7 },
        { transform: 'translateY(-4px) scale(1.04)', offset: 0.85 },
        { transform: 'translateY(0) scale(1)' },
      ],
      { duration: 700, easing: 'ease-out' },
    )
  }, [spins, reducedMotion])
  const bonus = state.phase === 'roll' && state.extraTurns > 0 && !!turn
  const ready = canRoll && !busy

  return (
    <section
      aria-label="Lượt chơi"
      className="ludo-hud z-20 rounded-2xl border border-[#5c1f28] bg-[#17060a]/80 p-3 text-[#fbeee6] shadow-2xl backdrop-blur"
    >
      {infos.length > 0 && <PlayerStrip infos={infos} turnIdx={state.turn} over={state.phase === 'over'} />}
      <div className="flex items-center gap-2">
        {turn && <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full ring-2 ring-white/70 transition-colors duration-500" style={{ backgroundColor: turn.color }} />}
        <span aria-live="polite" className="flex-1 overflow-hidden text-sm font-semibold">
          <span key={status.text} className="ludo-status block">
            {status.text}
          </span>
        </span>
        {seconds !== null && state.phase !== 'over' && <TimerRing seconds={seconds} total={turnSeconds} />}
      </div>
      {turn && state.phase !== 'over' && <p className="mt-0.5 truncate pl-5 text-xs text-[#e3b9ad]">Đến lượt: {turn.name}</p>}
      {bonus && <p className="pl-5 text-xs text-[#e3b9ad]">Được gieo thêm lượt ({state.extraTurns}/{LUDO_MAX_EXTRA_TURNS})</p>}
      {hint && <p className="mt-1 pl-5 text-xs leading-snug text-[#f5c842]">💡 {hint}</p>}
      <div className="mt-2.5 flex items-center gap-3">
        {showDice && (
          <div ref={diceRef} className="flex gap-2">
            {Array.from({ length: diceCount }, (_, i) => (
              <Dice key={i} value={dice[i]?.value ?? null} spins={spins} second={i === 1} dimmed={!dice[i] || state.phase === 'roll' || dice[i].used} />
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={onRoll}
          disabled={!ready}
          aria-label="Gieo xúc xắc"
          aria-keyshortcuts="Space Enter"
          className={cx(
            'flex flex-1 items-center justify-center gap-2 rounded-full bg-[#f5c842] px-4 py-2.5 font-bold text-[#2b2418] shadow-lg transition hover:bg-[#f0d28a] active:scale-95 disabled:bg-[#5c1f28] disabled:text-[#e3b9ad] disabled:shadow-none',
            ready && 'ludo-roll-ready',
          )}
        >
          <RollIcon size={18} /> Gieo
        </button>
        {allowPass && canPass && (
          <button
            type="button"
            onClick={onPass}
            disabled={busy}
            aria-label="Không đi"
            aria-keyshortcuts="P"
            className="rounded-full border border-[#f5c842] px-4 py-2.5 font-bold text-[#f5c842] transition hover:bg-[#f5c842]/15 active:scale-95 disabled:opacity-50"
          >
            Không đi
          </button>
        )}
      </div>
    </section>
  )
}
