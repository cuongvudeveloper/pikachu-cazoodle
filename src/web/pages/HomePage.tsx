import { Link } from 'react-router-dom'
import type { GameMeta } from '../../shared/games/types'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useGames } from '../lib/games'
import { formatNumber } from '../lib/format'
import { usePolling } from '../lib/usePolling'
import { GameCard } from '../components/GameCard'
import { LeaderboardTable } from '../components/LeaderboardTable'
import { QueryBoundary } from '../components/QueryBoundary'
import { RoomCard } from '../components/RoomCard'
import { useRoomActions } from '../components/useRoomActions'
import { Card, CardTitle, EmptyState, ErrorState, LinkButton, Skeleton, SkeletonList } from '../ui'
import { ChevronRightIcon, DoorIcon, TrophyIcon } from '../ui/icons'

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="min-w-24">
      <dd className="font-display text-3xl font-semibold tabular-nums text-paper-50">{value}</dd>
      <dt className="text-xs tracking-wide text-paper-400 uppercase">{label}</dt>
    </div>
  )
}

function TopPlayers({ meta }: { meta: GameMeta }) {
  const q = usePolling((signal) => api.leaderboard(meta.id, 'all', { signal }), 60_000, { key: meta.id })
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between gap-2">
        <CardTitle>
          <span aria-hidden="true">{meta.icon}</span> {meta.name}
        </CardTitle>
        <Link to={`/leaderboard/${meta.id}`} className="text-sm text-brass-300 hover:underline">
          Xem tất cả
        </Link>
      </div>
      <QueryBoundary query={q} compact skeleton={<SkeletonList rows={3} />}>
        {(d) =>
          d.entries.length === 0 ? (
            <p className="py-6 text-center text-sm text-paper-400">Chưa có ai lên bảng. Hãy là người đầu tiên!</p>
          ) : (
            <LeaderboardTable entries={d.entries} metric={d.metric} limit={5} compact />
          )
        }
      </QueryBoundary>
    </Card>
  )
}

export function Component() {
  const { user } = useAuth()
  const { games, loading: gamesLoading, error: gamesError, retry } = useGames()
  const overview = usePolling((signal) => api.overview({ signal }), 20_000)
  const rooms = usePolling((signal) => api.rooms({ status: 'open' }, { signal }), 5_000)
  const actions = useRoomActions()

  const live = (id: string) => overview.data?.perGame.find((g) => g.gameId === id)?.liveRooms

  return (
    <div className="mx-auto max-w-7xl space-y-14 px-4 py-8 sm:py-12">
      <section className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-end">
        <div className="space-y-5">
          <p className="text-xs font-semibold tracking-[0.22em] text-brass-400 uppercase">Sân chơi board game</p>
          <h1 className="font-display text-5xl leading-[1.05] font-semibold tracking-tight text-paper-50 sm:text-6xl">
            Một bàn cờ,
            <br />
            <span className="text-brass-300">nhiều trận hay.</span>
          </h1>
          <p className="max-w-xl text-lg text-paper-300">
            Nối thú Pikachu, cờ cá ngựa và nhiều trò khác. Mở phòng, rủ đồng nghiệp vào chơi và cùng leo bảng xếp hạng.
          </p>
          <div className="flex flex-wrap gap-3">
            <LinkButton to="/lobby" size="lg" iconLeft={<DoorIcon size={20} />}>
              Vào sảnh
            </LinkButton>
            {!user && (
              <LinkButton to="/register" size="lg" variant="secondary">
                Tạo tài khoản
              </LinkButton>
            )}
          </div>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-4 rounded-card border border-ink-700 bg-ink-850/80 p-5" aria-label="Thống kê tổng quan">
          {overview.data ? (
            <>
              <Stat label="Người chơi" value={formatNumber(overview.data.players)} />
              <Stat label="Trận hôm nay" value={formatNumber(overview.data.matchesToday)} />
              <Stat label="Phòng đang mở" value={formatNumber(overview.data.liveRooms)} />
            </>
          ) : overview.error ? (
            <p className="text-sm text-paper-300">Chưa tải được số liệu tổng quan.</p>
          ) : (
            <Skeleton className="h-14 w-full" />
          )}
        </dl>
      </section>

      <section aria-labelledby="games-h" className="space-y-4">
        <div className="flex items-end justify-between">
          <h2 id="games-h" className="font-display text-2xl font-semibold text-paper-50">
            Chọn trò chơi
          </h2>
          <Link to="/games" className="inline-flex items-center gap-1 text-sm text-brass-300 hover:underline">
            Tất cả trò chơi <ChevronRightIcon size={14} />
          </Link>
        </div>
        {gamesError ? (
          <ErrorState error={gamesError} onRetry={retry} />
        ) : gamesLoading ? (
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
                liveRooms={live(g.id)}
                onQuickPlay={() => void actions.quickPlay(g.id)}
                quickLoading={actions.busyId === 'quick'}
              />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="rooms-h" className="space-y-4">
        <div className="flex items-end justify-between">
          <h2 id="rooms-h" className="font-display text-2xl font-semibold text-paper-50">
            Phòng đang chờ người
          </h2>
          <Link to="/lobby" className="inline-flex items-center gap-1 text-sm text-brass-300 hover:underline">
            Vào sảnh <ChevronRightIcon size={14} />
          </Link>
        </div>
        <QueryBoundary query={rooms} skeleton={<SkeletonList rows={3} />} errorTitle="Không tải được danh sách phòng">
          {(d) =>
            d.rooms.length === 0 ? (
              <EmptyState
                icon={<DoorIcon />}
                title="Chưa có phòng nào đang mở"
                description="Sảnh đang vắng. Mở một phòng rồi rủ đồng nghiệp vào chơi nhé."
                action={
                  <LinkButton to="/games" size="sm">
                    Tạo phòng mới
                  </LinkButton>
                }
              />
            ) : (
              <ul className="grid gap-3 lg:grid-cols-2">
                {d.rooms.slice(0, 6).map((r) => (
                  <RoomCard
                    key={r.id}
                    room={r}
                    meta={games.find((g) => g.id === r.gameId)}
                    busy={actions.busyId === r.id}
                    onJoin={() => actions.join(r)}
                    onSpectate={() => actions.join(r, { asSpectator: true })}
                  />
                ))}
              </ul>
            )
          }
        </QueryBoundary>
      </section>

      {games.length > 0 && (
        <section aria-labelledby="top-h" className="space-y-4">
          <h2 id="top-h" className="flex items-center gap-2 font-display text-2xl font-semibold text-paper-50">
            <TrophyIcon className="text-brass-400" /> Cao thủ của từng trò
          </h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {games.map((g) => (
              <TopPlayers key={g.id} meta={g} />
            ))}
          </div>
        </section>
      )}
      {actions.dialog}
    </div>
  )
}
