import { Link } from 'react-router-dom'
import type { LeaderboardEntry } from '../../shared/api'
import type { GameMeta } from '../../shared/games/types'
import { cx } from '../lib/cx'
import { formatNumber } from '../lib/format'
import { Avatar } from '../ui'
import { CrownIcon } from '../ui/icons'

const MEDAL = ['text-brass-300', 'text-paper-200', 'text-[#c98a5a]']

export function LeaderboardTable({
  entries,
  metric,
  limit,
  highlightUserId,
  compact,
}: {
  entries: LeaderboardEntry[]
  metric: GameMeta['rankingMetric']
  limit?: number
  highlightUserId?: number | null
  compact?: boolean
}) {
  const rows = limit ? entries.slice(0, limit) : entries
  const metricLabel = metric === 'rating' ? 'Điểm hạng' : 'Tổng điểm'
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Bảng xếp hạng theo {metricLabel.toLowerCase()}</caption>
        <thead>
          <tr className="text-xs tracking-wide text-paper-400 uppercase">
            <th scope="col" className="w-12 py-2 pr-2 font-semibold">
              Hạng
            </th>
            <th scope="col" className="py-2 font-semibold">
              Người chơi
            </th>
            <th scope="col" className="py-2 text-right font-semibold">
              {metricLabel}
            </th>
            {!compact && (
              <>
                <th scope="col" className="hidden py-2 text-right font-semibold sm:table-cell">
                  Trận
                </th>
                <th scope="col" className="hidden py-2 text-right font-semibold sm:table-cell">
                  Thắng
                </th>
                <th scope="col" className="hidden py-2 text-right font-semibold md:table-cell">
                  Điểm cao nhất
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr
              key={e.user.id}
              className={cx('border-t border-ink-700/70', highlightUserId === e.user.id && 'bg-brass-400/10')}
            >
              <td className="py-2.5 pr-2">
                <span className={cx('inline-flex items-center gap-1 font-display text-lg font-semibold tabular-nums', MEDAL[e.rank - 1] ?? 'text-paper-300')}>
                  {e.rank === 1 && <CrownIcon size={16} />}
                  {e.rank}
                </span>
              </td>
              <td className="py-2.5">
                <Link to={`/u/${encodeURIComponent(e.user.username)}`} className="inline-flex items-center gap-2.5 hover:text-brass-300">
                  <Avatar user={e.user} size="sm" />
                  <span className="min-w-0 truncate font-semibold text-paper-50">{e.user.displayName}</span>
                </Link>
              </td>
              <td className="py-2.5 text-right font-semibold tabular-nums text-brass-300">
                {formatNumber(metric === 'rating' ? e.rating : e.totalScore)}
              </td>
              {!compact && (
                <>
                  <td className="hidden py-2.5 text-right tabular-nums text-paper-200 sm:table-cell">{e.played}</td>
                  <td className="hidden py-2.5 text-right tabular-nums text-paper-200 sm:table-cell">{e.wins}</td>
                  <td className="hidden py-2.5 text-right tabular-nums text-paper-200 md:table-cell">{formatNumber(e.bestScore)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
