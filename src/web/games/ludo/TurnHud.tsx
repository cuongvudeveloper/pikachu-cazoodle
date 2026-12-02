import { useSecondsLeft } from '../../ui/Countdown'
import { cx } from '../../lib/cx'
import { LUDO_MAX_EXTRA_TURNS, type LudoDie, type LudoState } from '../../../shared/games/ludo/types'
import { Dice } from './Dice'
import { RollIcon, TimerIcon } from './icons'
import type { SeatInfo } from './seats'

export interface HudStatus {
  text: string
  tone: 'go' | 'wait' | 'over'
}

/** Status sentence: what to do now. */
export function hudStatus(state: LudoState, turn: SeatInfo | undefined, mine: SeatInfo | undefined, legalCount: number): HudStatus {
  if (state.phase === 'over') return { text: 'Ván đấu đã kết thúc', tone: 'over' }
  if (!turn) return { text: 'Đang chờ…', tone: 'wait' }
  if (mine && mine.seat.eliminated) return { text: 'Bạn đã bị loại khỏi ván', tone: 'wait' }
  if (mine && mine.idx === turn.idx) {
    if (state.phase === 'roll') return { text: 'Lượt bạn — gieo xúc xắc!', tone: 'go' }
    return { text: legalCount > 0 ? 'Chọn ngựa để đi' : 'Không có nước đi', tone: 'go' }
  }
  return { text: mine ? 'Lượt đối thủ' : 'Đang xem ván đấu', tone: 'wait' }
}

export interface TurnHudProps {
  state: LudoState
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
}

/** Small floating control: whose colour plays, status, turn timer, the roll button and (2D only) the dice. */
export function TurnHud({ state, turn, mine, legalCount, dice, diceCount, showDice, spins, canRoll, busy, now, onRoll }: TurnHudProps) {
  const seconds = useSecondsLeft(state.deadline, now)
  const status = hudStatus(state, turn, mine, legalCount)
  const urgent = seconds !== null && seconds <= 5
  const bonus = state.phase === 'roll' && state.extraTurns > 0 && !!turn
  const ready = canRoll && !busy

  return (
    <section
      aria-label="Lượt chơi"
      className="ludo-hud z-20 rounded-2xl border border-[#5c1f28] bg-[#17060a]/80 p-3 text-[#fbeee6] shadow-2xl backdrop-blur"
    >
      <div className="flex items-center gap-2">
        {turn && <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full ring-2 ring-white/70" style={{ backgroundColor: turn.color }} />}
        <span aria-live="polite" className="flex-1 text-sm font-semibold">
          {status.text}
        </span>
        {seconds !== null && state.phase !== 'over' && (
          <span
            role="timer"
            aria-label={`Còn ${seconds} giây`}
            className={cx('flex items-center gap-1 text-sm font-bold tabular-nums', urgent ? 'text-rose-400' : 'text-[#f5c842]')}
          >
            <TimerIcon size={14} /> {seconds}s
          </span>
        )}
      </div>
      {turn && state.phase !== 'over' && <p className="mt-0.5 truncate pl-5 text-xs text-[#e3b9ad]">Đang chơi: {turn.name}</p>}
      {bonus && <p className="pl-5 text-xs text-[#e3b9ad]">Được gieo thêm lượt ({state.extraTurns}/{LUDO_MAX_EXTRA_TURNS})</p>}
      <div className="mt-2.5 flex items-center gap-3">
        {showDice && (
          <div className="flex gap-2">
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
      </div>
    </section>
  )
}
