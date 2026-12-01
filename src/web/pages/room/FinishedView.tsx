import type { RoomView } from '../../../shared/api'
import type { GameMeta } from '../../../shared/games/types'
import { api } from '../../lib/api'
import { useQuery } from '../../lib/usePolling'
import { MatchResults } from '../../components/MatchResults'
import { QueryBoundary } from '../../components/QueryBoundary'
import { useRoomActions } from '../../components/useRoomActions'
import { Button, Card, LinkButton, SkeletonList, Spinner } from '../../ui'
import { TrophyIcon } from '../../ui/icons'

/** Results of a finished room: placements, scores and rating changes from the recorded match. */
export function FinishedView({ room, meta, myUserId }: { room: RoomView; meta: GameMeta | undefined; myUserId: number | null }) {
  const actions = useRoomActions()
  const matchId = room.matchId
  const q = useQuery((signal) => api.match(matchId as number, { signal }), `fm${matchId}`, { enabled: matchId !== null })

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-1 text-center">
        <TrophyIcon size={36} className="mx-auto text-brass-400" />
        <h2 className="font-display text-3xl font-semibold text-paper-50">Trận đấu kết thúc</h2>
        <p className="text-paper-300">{meta ? `${meta.name} - ${room.name}` : room.name}</p>
      </div>
      {matchId === null ? (
        <Card className="flex items-center justify-center gap-3 py-10 text-paper-300">
          <Spinner /> Đang tổng hợp kết quả...
        </Card>
      ) : (
        <QueryBoundary query={q} skeleton={<SkeletonList rows={3} />} errorTitle="Không tải được kết quả">
          {({ match }) => <MatchResults match={match} highlightUserId={myUserId} />}
        </QueryBoundary>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        <Button size="lg" loading={actions.busyId === 'quick'} onClick={() => void actions.quickPlay(room.gameId)}>
          Chơi lại
        </Button>
        <LinkButton to="/lobby" size="lg" variant="secondary">
          Về sảnh
        </LinkButton>
        {matchId !== null && (
          <LinkButton to={`/matches/${matchId}`} size="lg" variant="ghost">
            Chi tiết trận
          </LinkButton>
        )}
      </div>
      {actions.dialog}
    </div>
  )
}
