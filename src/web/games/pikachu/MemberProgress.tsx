import { formatNumber } from '../../lib/format'
import type { MemberProgressProps } from '../types'
import { readProgress } from './progressView'

/** Compact standings cell: score, level and a thin "pieces left" bar. */
export function PikachuMemberProgress({ member }: MemberProgressProps) {
  const p = readProgress(member.progress)
  if (!p) return <span className="text-xs text-paper-400">-</span>
  const cleared = p.totalPieces > 0 ? Math.min(1, Math.max(0, 1 - p.remainPieces / p.totalPieces)) : 0
  return (
    <span className="inline-flex flex-col items-end gap-1 text-xs tabular-nums text-paper-200">
      <span>
        <strong className="font-semibold text-brass-300">{formatNumber(p.score)}</strong>
        <span className="ml-1.5 text-paper-400">Bàn {p.level}</span>
      </span>
      {p.totalPieces > 0 && (
        <span
          role="img"
          aria-label={`Còn ${p.remainPieces} quân trên bàn`}
          className="block h-1 w-16 overflow-hidden rounded-full bg-ink-700"
        >
          <span className="block h-full rounded-full bg-jade-400" style={{ width: `${Math.round(cleared * 100)}%` }} />
        </span>
      )}
    </span>
  )
}
