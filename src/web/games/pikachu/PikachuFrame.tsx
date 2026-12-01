import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'
import { Spinner } from '../../ui'
import { Hud } from './Hud'
import { PikachuBoard } from './PikachuBoard'
import type { BoardView, Cell } from './boardView'
import type { HudState } from './session'
import { sound } from './sound'

export const THEME_COUNT = 5

export function randomTheme(): number {
  return Math.floor(Math.random() * THEME_COUNT) + 1
}

export interface PikachuFrameProps {
  /** Background tone, 1..THEME_COUNT. */
  theme: number
  hud: HudState | null
  roomSeconds?: number | null
  loading?: boolean
  onView: (view: BoardView | null) => void
  onCell?: (cell: Cell) => void
  controls: ReactNode
  /** Status chip pinned to the top of the board area. */
  banner?: ReactNode
  /** Covers the board (errors, waiting states). */
  overlay?: ReactNode
  className?: string
}

/** Shared playing layout: HUD, board stage, controls. Portrait, desktop and landscape-phone aware. */
export function PikachuFrame({
  theme,
  hud,
  roomSeconds,
  loading = false,
  onView,
  onCell,
  controls,
  banner,
  overlay,
  className,
}: PikachuFrameProps) {
  return (
    <div className={cx('pk-root', className)} data-theme={theme} onPointerDownCapture={() => sound.unlock()}>
      <Hud hud={hud} roomSeconds={roomSeconds} />
      <div className="pk-play">
        <PikachuBoard onView={onView} onCell={onCell} />
        {banner && <div className="pk-banner">{banner}</div>}
        {loading && (
          <div className="pk-overlay">
            <Spinner size={28} label="Đang tải bàn cờ" />
            <span>Đang tải bàn cờ…</span>
          </div>
        )}
        {overlay && <div className="pk-overlay pk-overlay--solid">{overlay}</div>}
      </div>
      {controls}
    </div>
  )
}
