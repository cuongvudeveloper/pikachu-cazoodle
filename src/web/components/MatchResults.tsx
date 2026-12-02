import { Link } from 'react-router-dom'
import type { MatchSummary } from '../../shared/api'
import { cx } from '../lib/cx'
import { formatNumber, signed } from '../lib/format'
import { Avatar, Badge } from '../ui'
import { CrownIcon } from '../ui/icons'

/** Placement table with scores and rating deltas for one match. */
export function MatchResults({ match, highlightUserId }: { match: MatchSummary; highlightUserId?: number | null }) {
  const rows = [...match.participants].sort((a, b) => a.placement - b.placement || b.score - a.score)
  return (
    <ol className="space-y-2">
      {rows.map((p) => (
        <li
          key={p.user.id}
          className={cx(
            'flex items-center gap-3 rounded-card border px-4 py-3',
            p.placement === 1 ? 'border-brass-500/50 bg-brass-400/10' : 'border-ink-700 bg-ink-850',
            highlightUserId === p.user.id && 'ring-2 ring-brass-400/50',
          )}
        >
          <span
            className={cx(
              'grid size-9 shrink-0 place-items-center rounded-full font-display text-lg font-bold tabular-nums',
              p.placement === 1 ? 'bg-brass-400 text-ink-950' : 'bg-ink-700 text-paper-200',
            )}
            aria-label={`Hạng ${p.placement}`}
          >
            {p.placement === 1 ? <CrownIcon size={18} /> : p.placement}
          </span>
          <Avatar user={p.user} />
          <div className="min-w-0 flex-1">
            <Link to={`/u/${encodeURIComponent(p.user.username)}`} className="block truncate font-semibold text-paper-50 hover:text-brass-300">
              {p.user.displayName}
            </Link>
            <p className="flex flex-wrap gap-x-3 text-xs text-paper-400">
              {p.eliminated && <span className="text-lacquer-400">Bị loại</span>}
              {Object.entries(p.details).map(([k, v]) => (
                <span key={k}>
                  {DETAIL_LABELS[k] ?? k}: {v}
                </span>
              ))}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-xl font-semibold tabular-nums text-paper-50">{formatNumber(p.score)}</p>
            {match.ranked && (
              <Badge tone={p.ratingDelta > 0 ? 'jade' : p.ratingDelta < 0 ? 'lacquer' : 'neutral'}>
                {signed(p.ratingDelta)} Elo
              </Badge>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}

const DETAIL_LABELS: Record<string, string> = {
  level: 'Cấp',
  horsesFinished: 'Ngựa về đích',
  captures: 'Lần đá ngựa',
  pieces: 'Quân còn lại',
}
