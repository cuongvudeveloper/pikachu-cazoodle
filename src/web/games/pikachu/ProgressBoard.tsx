import { useCallback, useEffect, useRef, useState } from 'react'
import { PikachuBoard } from './PikachuBoard'
import type { BoardView } from './boardView'
import type { ProgressSummary } from './progressView'

/** How long a spectated match path stays visible (progress arrives every ~2 s). */
const PATH_VISIBLE_MS = 600

/** Read-only board that mirrors a contestant's reported progress. Reuses the live board renderer. */
export function ProgressBoard({
  progress,
  compact = true,
  maxScale,
}: {
  progress: ProgressSummary | null
  compact?: boolean
  maxScale?: number
}) {
  const [view, setView] = useState<BoardView | null>(null)
  const lastPathTs = useRef(0)
  /** Cheap fingerprint of the last matrix pushed to the view; unchanged polls skip the tile writes. */
  const lastMat = useRef<{ view: BoardView; key: string } | null>(null)
  const pathTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const onView = useCallback((v: BoardView | null) => setView(v), [])

  useEffect(() => {
    if (!view || !progress?.mat) return
    if (view.cols !== progress.cols || view.rows !== progress.rows) view.build(progress.cols, progress.rows)
    const key = `${progress.cols}x${progress.rows}:${progress.mat.map((c) => c.join(',')).join('|')}`
    if (lastMat.current?.view !== view || lastMat.current.key !== key) {
      view.setMatrix(progress.mat)
      lastMat.current = { view, key }
    }
    const sel = progress.firstSel
    view.select(sel && (progress.mat[sel.i]?.[sel.j] ?? 0) > 0 ? sel : null)
    if (progress.lastPath && progress.pathTs && progress.pathTs !== lastPathTs.current) {
      lastPathTs.current = progress.pathTs
      view.drawPath(progress.lastPath)
      clearTimeout(pathTimer.current)
      pathTimer.current = setTimeout(() => view.hideLines(), PATH_VISIBLE_MS)
    }
  }, [view, progress])

  useEffect(() => () => clearTimeout(pathTimer.current), [])

  return <PikachuBoard onView={onView} compact={compact} maxScale={maxScale} />
}
