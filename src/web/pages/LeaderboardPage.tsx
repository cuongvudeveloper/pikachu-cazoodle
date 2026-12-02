import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useGames } from '../lib/games'
import { accentStyle } from '../lib/accent'
import { usePolling } from '../lib/usePolling'
import { LeaderboardTable } from '../components/LeaderboardTable'
import { QueryBoundary } from '../components/QueryBoundary'
import { Card, EmptyState, ErrorState, PageHeader, SkeletonList, Tabs } from '../ui'
import { TrophyIcon } from '../ui/icons'
import { NotFoundView } from './NotFoundPage'

export function Component() {
  const { gameId } = useParams()
  const { games, get, loading, error, retry } = useGames()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [period, setPeriod] = useState<'all' | 'week'>('all')
  const selected = gameId ? get(gameId) : games[0]
  const board = usePolling(
    (signal) => api.leaderboard(selected!.id, period, { signal }),
    30_000,
    { key: `${selected?.id}|${period}`, enabled: !!selected },
  )

  if (error) return <div className="mx-auto max-w-xl px-4 py-12"><ErrorState error={error} onRetry={retry} /></div>
  if (!loading && gameId && !selected) return <NotFoundView title="Không có trò chơi này" />
  if (!selected) return <div className="mx-auto max-w-3xl px-4 py-8"><SkeletonList rows={6} /></div>

  return (
    <div style={accentStyle(selected.accent)} className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <PageHeader
        eyebrow="Bảng vàng"
        title="Xếp hạng"
        description={selected.rankingMetric === 'rating' ? 'Xếp theo điểm Elo từ các trận tính hạng.' : 'Xếp theo tổng điểm tích lũy từ các trận tính hạng.'}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label="Chọn trò chơi"
          value={selected.id}
          onChange={(id) => navigate(`/leaderboard/${id}`)}
          items={games.map((g) => ({ value: g.id, label: `${g.icon} ${g.name}` }))}
        />
        <Tabs
          label="Khoảng thời gian"
          value={period}
          onChange={setPeriod}
          items={[
            { value: 'all', label: 'Tất cả' },
            { value: 'week', label: 'Tuần này' },
          ]}
        />
      </div>
      <Card>
        <QueryBoundary query={board} skeleton={<SkeletonList rows={8} />} errorTitle="Không tải được bảng xếp hạng">
          {(d) =>
            d.entries.length === 0 ? (
              <EmptyState
                icon={<TrophyIcon />}
                title="Bảng xếp hạng còn trống"
                description={period === 'week' ? 'Tuần này chưa có trận tính hạng nào. Vào chơi để dẫn đầu!' : 'Chưa ai chơi trận tính hạng nào. Vào chơi để ghi tên mình lên bảng!'}
              />
            ) : (
              <LeaderboardTable entries={d.entries} metric={d.metric} highlightUserId={user?.id} />
            )
          }
        </QueryBoundary>
      </Card>
    </div>
  )
}
