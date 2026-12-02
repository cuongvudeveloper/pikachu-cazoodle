import { useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'
import { GridIcon, HintIcon, ReplayIcon, ShuffleIcon, SpeakerOffIcon, SpeakerOnIcon } from './icons'
import type { HudState } from './session'
import { sound } from './sound'

function Btn({
  label,
  hint,
  onClick,
  children,
  badge,
  className,
  pressed,
}: {
  label: string
  hint?: string
  onClick: () => void
  children: ReactNode
  badge?: ReactNode
  className?: string
  pressed?: boolean
}) {
  return (
    <button
      type="button"
      className={cx('pk-btn', className)}
      onClick={onClick}
      title={hint ?? label}
      aria-label={hint ? `${label}. ${hint}` : label}
      aria-pressed={pressed}
    >
      {children}
      <span className="pk-btn-label" aria-hidden="true">
        {label}
      </span>
      {badge}
    </button>
  )
}

export interface ControlsProps {
  hud: HudState | null
  onShuffle: () => void
  onHint: () => void
  /** Solo only. */
  onSize?: () => void
  onReplay?: () => void
}

export function Controls({ hud, onShuffle, onHint, onSize, onReplay }: ControlsProps) {
  const soundOn = useSyncExternalStore(sound.subscribe, sound.getSnapshot, () => true)
  const hintsLeft = hud?.hintsLeft ?? 0
  const hintLimit = hud?.hintLimit ?? 0
  const spent = hintsLeft <= 0
  return (
    <div className="pk-controls">
      <Btn
        label="Âm thanh"
        hint={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}
        pressed={soundOn}
        onClick={() => sound.setEnabled(!soundOn)}
        className={cx(!soundOn && 'is-muted')}
      >
        {soundOn ? <SpeakerOnIcon /> : <SpeakerOffIcon />}
      </Btn>
      <Btn
        label="Đổi vị trí"
        hint={`Xáo lại các quân, trừ ${hud?.shufflePenalty ?? 0} điểm và một lượt đổi`}
        onClick={onShuffle}
      >
        <ShuffleIcon />
      </Btn>
      <Btn
        label="Gợi ý"
        hint={
          spent
            ? `Đã dùng hết ${hintLimit} lượt gợi ý của trận này`
            : `Gợi ý một cặp, còn ${hintsLeft}/${hintLimit} lượt cho cả trận`
        }
        onClick={onHint}
        className={cx(spent && 'is-spent')}
        badge={
          <span className="pk-badge" aria-hidden="true">
            {hintsLeft}
          </span>
        }
      >
        <HintIcon />
      </Btn>
      {onSize && (
        <Btn label="Cỡ bàn" hint="Chọn cỡ bàn" onClick={onSize}>
          <GridIcon />
        </Btn>
      )}
      {onReplay && (
        <Btn label="Chơi lại" hint="Bắt đầu lại từ bàn 1" onClick={onReplay} className="is-primary">
          <ReplayIcon />
        </Btn>
      )}
    </div>
  )
}
