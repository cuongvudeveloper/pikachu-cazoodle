import { api } from '../lib/api'
import { useGames } from '../lib/games'
import { usePolling } from '../lib/usePolling'
import { GameCard } from '../components/GameCard'
import { useRoomActions } from '../components/useRoomActions'
import { ErrorState, PageHeader, Skeleton } from '../ui'

export function Component() {
  const { games, loading, error, retry } = useGames()
  const overview = usePolling((s) => api.overview({ signal: s }), 30_000)
  const actions = useRoomActions()
  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8">
      <PageHeader eyebrow="Thư viện" title="Trò chơi" description="Chọn một trò rồi tạo phòng, hoặc bấm Chơi nhanh để được ghép với người khác." />
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {games.map((g) => (
            <GameCard
              key={g.id}
              meta={g}
              liveRooms={overview.data?.perGame.find((p) => p.gameId === g.id)?.liveRooms}
              onQuickPlay={() => void actions.quickPlay(g.id)}
              quickLoading={actions.busyId === 'quick'}
            />
          ))}
        </div>
      )}
      {actions.dialog}
    </div>
  )
}
