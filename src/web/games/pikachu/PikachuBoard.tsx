import { memo, useLayoutEffect, useRef } from 'react'
import { cx } from '../../lib/cx'
import { BoardView } from './boardView'
import type { Cell } from './boardView'
import './pikachu.css'

export interface PikachuBoardProps {
  /** Receives the imperative view once the DOM exists (null on unmount). */
  onView: (view: BoardView | null) => void
  /** Pointer selection. Omit for a read-only board (spectator cards). */
  onCell?: (cell: Cell) => void
  /** Called on every pointerdown (used to unlock audio on iOS). */
  onGesture?: () => void
  /** Spectator card: no timer track, fits the width of its container. */
  compact?: boolean
  maxScale?: number
  className?: string
}

/**
 * Thin React shell around BoardView. It renders only the scaffolding (stage, wrapper, board,
 * timer track); the tiles are created and updated imperatively for performance.
 */
export const PikachuBoard = memo(function PikachuBoard({
  onView,
  onCell,
  onGesture,
  compact = false,
  maxScale,
  className,
}: PikachuBoardProps) {
  const stage = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const board = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const fill = useRef<HTMLDivElement>(null)
  const viewRef = useRef<BoardView | null>(null)
  const cbRef = useRef({ onCell, onGesture })
  const onViewRef = useRef(onView)

  useLayoutEffect(() => {
    cbRef.current = { onCell, onGesture }
    onViewRef.current = onView
  })

  useLayoutEffect(() => {
    if (!stage.current || !wrap.current || !board.current) return
    const view = new BoardView(
      {
        stage: stage.current,
        wrap: wrap.current,
        board: board.current,
        track: compact ? null : track.current,
        fill: compact ? null : fill.current,
      },
      { maxScale, fit: compact ? 'width' : 'contain' },
    )
    viewRef.current = view
    onViewRef.current(view)
    return () => {
      view.destroy()
      viewRef.current = null
      onViewRef.current(null)
    }
  }, [compact, maxScale])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    cbRef.current.onGesture?.()
    const handler = cbRef.current.onCell
    const view = viewRef.current
    if (!handler || !view) return
    const cell = view.cellAt(e.clientX, e.clientY)
    if (cell) {
      e.preventDefault()
      handler(cell)
    }
  }

  return (
    <div ref={stage} className={cx('pk-stage', compact && 'pk-stage--compact', className)}>
      <div
        ref={wrap}
        className={cx('pk-boardwrap', !onCell && 'is-readonly')}
        onPointerDown={handlePointerDown}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div ref={board} className="pk-board" role="img" aria-label="Bàn cờ Pikachu" />
        {!compact && (
          <div ref={track} className="pk-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-label="Thời gian còn lại">
            <div ref={fill} className="pk-fill" />
          </div>
        )}
      </div>
    </div>
  )
})
