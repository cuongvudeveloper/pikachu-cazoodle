import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { GameId } from '../../shared/games/types'
import { api } from '../lib/api'
import { useGames } from '../lib/games'
import { formatDateTime, formatDuration, formatNumber, signed } from '../lib/format'
import type { MatchSummary } from '../../shared/api'
import { useQuery } from '../lib/usePolling'
import { Badge, Button, EmptyState, ErrorState, SkeletonList, Tabs, useToast } from '../ui'
import { ClockIcon, SwordsIcon } from '../ui/icons'

function MatchRow({ match, username }: { match: MatchSummary; username: string }) {
  const { get } = useGames()
  const meta = get(match.gameId)
  const mine = match.participants.find((p) => p.user.username.toLowerCase() === username.toLowerCase())
  const won = mine?.placement === 1
  return (
    <li>
      <Link
        to={`/matches/${match.id}`}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-ink-700 bg-ink-850 px-4 py-3 transition-colors hover:bg-ink-800"
      >
        <span className="text-2xl" aria-hidden="true">
          {meta?.icon ?? '🎲'}
        </span>
        <div className="min-w-0 flex-1 basis-40">
          <p className="truncate font-semibold text-paper-50">{match.roomName ?? (match.mode === 'solo' ? 'Chơi một mình' : `Trận #${match.id}`)}</p>
          <p className="flex flex-wrap items-center gap-x-3 text-xs text-paper-400">
            <span>{meta?.name ?? match.gameId}</span>
            <span>{formatDateTime(match.endedAt)}</span>
            <span className="inline-flex items-center gap-1">
              <ClockIcon size={12} /> {formatDuration(match.durationSeconds)}
            </span>
          </p>
        </div>
        {mine && (
          <div className="flex items-center gap-2">
            <Badge tone={won ? 'brass' : 'neutral'}>{match.mode === 'solo' ? 'Một mình' : `Hạng ${mine.placement}/${match.participants.length}`}</Badge>
            <span className="font-display text-lg font-semibold tabular-nums text-paper-50">{formatNumber(mine.score)}</span>
            {match.ranked && (
              <Badge tone={mine.ratingDelta > 0 ? 'jade' : mine.ratingDelta < 0 ? 'lacquer' : 'neutral'}>{signed(mine.ratingDelta)}</Badge>
            )}
          </div>
        )}
      </Link>
    </li>
  )
}

/** Paginated match history of one user with a per-game filter. */
export function MatchHistory({ username }: { username: string }) {
  const { games } = useGames()
  const toast = useToast()
  const [game, setGame] = useState<GameId | 'all'>('all')
  const key = `${username}|${game}`
  const first = useQuery((signal) => api.userMatches(username, { game: game === 'all' ? undefined : game }, { signal }), key)
  const [extra, setExtra] = useState<{ key: string; items: MatchSummary[]; cursor: string | null } | null>(null)
  const [busy, setBusy] = useState(false)

  const ext = extra && extra.key === key ? extra : null
  const items = [...(first.data?.matches ?? []), ...(ext?.items ?? [])]
  const cursor = ext ? ext.cursor : (first.data?.nextCursor ?? null)

  const loadMore = async () => {
    if (!cursor) return
    setBusy(true)
    try {
      const res = await api.userMatches(username, { game: game === 'all' ? undefined : game, cursor })
      setExtra({ key, items: [...(ext?.items ?? []), ...res.matches], cursor: res.nextCursor })
    } catch (err) {
      toast.fromError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="history-h" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="history-h" className="font-display text-2xl font-semibold text-paper-50">
          Lịch sử trận
        </h2>
        <Tabs
          size="sm"
          label="Lọc theo trò chơi"
          value={game}
          onChange={setGame}
          items={[{ value: 'all' as const, label: 'Tất cả' }, ...games.map((g) => ({ value: g.id, label: g.name }))]}
        />
      </div>
      {first.data === undefined && first.error ? (
        <ErrorState error={first.error} onRetry={() => void first.refresh()} compact />
      ) : first.data === undefined ? (
        <SkeletonList rows={4} />
      ) : items.length === 0 ? (
        <EmptyState icon={<SwordsIcon />} title="Chưa có trận nào" description="Các trận bạn đã chơi sẽ hiện ở đây. Vào sảnh để chơi trận đầu tiên nhé." />
      ) : (
        <>
          <ul className="space-y-2">
            {items.map((m) => (
              <MatchRow key={m.id} match={m} username={username} />
            ))}
          </ul>
          {cursor && (
            <div className="flex justify-center">
              <Button variant="secondary" loading={busy} onClick={() => void loadMore()}>
                Xem thêm
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
