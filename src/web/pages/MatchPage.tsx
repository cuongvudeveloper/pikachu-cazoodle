import { Link, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useGames } from '../lib/games'
import { ApiRequestError } from '../lib/errors'
import { formatDateTime, formatDuration } from '../lib/format'
import { useQuery } from '../lib/usePolling'
import { MatchResults } from '../components/MatchResults'
import { QueryBoundary } from '../components/QueryBoundary'
import { Badge, Card, PageHeader, SkeletonList } from '../ui'
import { NotFoundView } from './NotFoundPage'

export function Component() {
  const { id } = useParams()
  const matchId = Number(id)
  const { get } = useGames()
  const { user } = useAuth()
  const valid = Number.isInteger(matchId) && matchId > 0
  const q = useQuery((signal) => api.match(matchId, { signal }), `m${id}`, { enabled: valid })
  if (!valid || (q.error instanceof ApiRequestError && q.error.code === 'not_found')) {
    return <NotFoundView title="Không tìm thấy trận" />
  }
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <QueryBoundary query={q} skeleton={<SkeletonList rows={4} />} errorTitle="Không tải được trận">
        {({ match }) => {
          const meta = get(match.gameId)
          return (
            <>
              <PageHeader
                eyebrow={`${meta?.icon ?? ''} ${meta?.name ?? match.gameId}`}
                title={match.roomName ?? (match.mode === 'solo' ? 'Trận chơi một mình' : `Trận #${match.id}`)}
                description={`${formatDateTime(match.startedAt)} - kéo dài ${formatDuration(match.durationSeconds)}`}
                actions={
                  <>
                    <Badge tone={match.mode === 'solo' ? 'neutral' : 'brass'}>{match.mode === 'solo' ? 'Chơi một mình' : 'Phòng'}</Badge>
                    <Badge tone={match.ranked ? 'jade' : 'neutral'}>{match.ranked ? 'Tính hạng' : 'Không tính hạng'}</Badge>
                  </>
                }
              />
              <MatchResults match={match} highlightUserId={user?.id} />
              <Card className="flex flex-wrap justify-between gap-3 text-sm text-paper-300">
                <Link to={`/leaderboard/${match.gameId}`} className="text-brass-300 hover:underline">
                  Xem bảng xếp hạng {meta?.name ?? ''}
                </Link>
                <Link to="/lobby" className="text-brass-300 hover:underline">
                  Về sảnh
                </Link>
              </Card>
            </>
          )
        }}
      </QueryBoundary>
    </div>
  )
}
