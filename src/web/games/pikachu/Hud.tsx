import { cx } from '../../lib/cx'
import { formatClock } from '../../lib/format'
import type { HudState } from './session'

function Stat({ label, value, tone }: { label: string; value: number; tone: 'level' | 'blood' | 'score' | 'best' }) {
  return (
    <div className={cx('pk-stat', `pk-stat--${tone}`)}>
      <span className="pk-stat-k">{label}</span>
      {/* Re-keyed on change so the value "bumps" when it updates. */}
      <span key={value} className="pk-stat-v pk-bump">
        {value}
      </span>
    </div>
  )
}

export interface HudProps {
  hud: HudState | null
  /** Seconds left in the room, or null outside rooms. */
  roomSeconds?: number | null
}

/** Level, shuffle lives, score, personal best and (in rooms) the room clock. */
export function Hud({ hud, roomSeconds = null }: HudProps) {
  return (
    <div className="pk-hud" aria-label="Chỉ số ván chơi">
      <Stat label="Bàn" value={hud?.level ?? 1} tone="level" />
      <Stat label="Lượt đổi" value={hud?.blood ?? 0} tone="blood" />
      <Stat label="Điểm" value={hud?.score ?? 0} tone="score" />
      <Stat label="Kỷ lục" value={hud?.best ?? 0} tone="best" />
      {roomSeconds !== null && (
        <div className={cx('pk-stat pk-stat--room', roomSeconds <= 60 && 'is-low')}>
          <span className="pk-stat-k">Phòng</span>
          <span className="pk-stat-v" role="timer" aria-label={`Phòng còn ${formatClock(roomSeconds)}`}>
            {formatClock(roomSeconds)}
          </span>
        </div>
      )}
    </div>
  )
}
