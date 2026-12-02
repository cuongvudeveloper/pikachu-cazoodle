import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { accentStyle } from '../lib/accent'
import { useAuth } from '../lib/auth'
import { useGames } from '../lib/games'
import { usePolling } from '../lib/usePolling'
import { CreateRoomDialog } from '../components/CreateRoomDialog'
import { playerRange } from '../components/GameCard'
import { LeaderboardTable } from '../components/LeaderboardTable'
import { QueryBoundary } from '../components/QueryBoundary'
import { RoomCard } from '../components/RoomCard'
import { useRoomActions } from '../components/useRoomActions'
import { Badge, Button, Card, CardTitle, EmptyState, ErrorState, LinkButton, Skeleton, SkeletonList } from '../ui'
import { BoltIcon, ClockIcon, DoorIcon, PlusIcon, UsersIcon } from '../ui/icons'
import { Link, useNavigate } from 'react-router-dom'
import { NotFoundView } from './NotFoundPage'

export function Component() {
  const { gameId } = useParams()
  const { get, loading, error, retry } = useGames()
  const meta = gameId ? get(gameId) : undefined
  if (loading) return <div className="mx-auto max-w-5xl space-y-4 px-4 py-8"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>
  if (error) return <div className="mx-auto max-w-xl px-4 py-12"><ErrorState error={error} onRetry={retry} /></div>
  if (!meta) return <NotFoundView title="Không có trò chơi này" />
  return <GameView key={meta.id} gameId={meta.id} />
}

function GameView({ gameId }: { gameId: string }) {
  const { get } = useGames()
  const meta = get(gameId)
  const { user } = useAuth()
  const navigate = useNavigate()
  const actions = useRoomActions()
  const [creating, setCreating] = useState(false)
  const rooms = usePolling((s) => api.rooms({ game: meta?.id, status: 'open' }, { signal: s }), 5_000, { key: gameId })
  const board = usePolling((s) => api.leaderboard(meta!.id, 'all', { signal: s }), 60_000, { key: gameId })
  if (!meta) return null

  const openCreate = () => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/games/${meta.id}`)}`)
      return
    }
    setCreating(true)
  }

  return (
    <div style={accentStyle(meta.accent)} className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <section className="relative overflow-hidden rounded-sheet border border-ink-600 bg-ink-850 p-6 shadow-lift sm:p-8">
        <div className="pointer-events-none absolute -top-24 -right-20 size-80 rounded-full bg-(color:--accent) opacity-15 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center">
          <div className="grid size-24 shrink-0 place-items-center rounded-sheet border border-(--accent)/50 bg-ink-900 text-6xl" aria-hidden="true">
            {meta.icon}
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <h1 className="font-display text-4xl font-semibold tracking-tight text-paper-50">{meta.name}</h1>
            <p className="max-w-2xl text-paper-200">{meta.description}</p>
            <div className="flex flex-wrap gap-2">
              <Badge tone="accent"><UsersIcon size={14} /> {playerRange(meta)}</Badge>
              <Badge tone="accent"><ClockIcon size={14} /> {meta.defaultDurationMinutes} phút mỗi trận</Badge>
              <Badge tone="neutral">{meta.rankingMetric === 'rating' ? 'Xếp hạng theo điểm Elo' : 'Xếp hạng theo tổng điểm'}</Badge>
            </div>
          </div>
        </div>
        <div className="relative mt-6 flex flex-wrap gap-3">
          <Button variant="accent" size="lg" iconLeft={<BoltIcon size={20} />} loading={actions.busyId === 'quick'} onClick={() => void actions.quickPlay(meta.id)}>
            Chơi nhanh
          </Button>
          <Button variant="primary" size="lg" iconLeft={<PlusIcon size={20} />} onClick={openCreate}>
            Tạo phòng
          </Button>
          {meta.hasSolo && (
            <LinkButton to={`/solo/${meta.id}`} variant="secondary" size="lg">
              Chơi một mình
            </LinkButton>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-8">
          <section aria-labelledby="open-rooms" className="space-y-3">
            <h2 id="open-rooms" className="font-display text-2xl font-semibold text-paper-50">
              Phòng đang mở
            </h2>
            <QueryBoundary query={rooms} skeleton={<SkeletonList rows={3} />} errorTitle="Không tải được danh sách phòng">
              {(d) =>
                d.rooms.length === 0 ? (
                  <EmptyState
                    icon={<DoorIcon />}
                    title={`Chưa có phòng ${meta.name} nào`}
                    description="Mở phòng đầu tiên, hoặc bấm Chơi nhanh để được ghép tự động."
                    action={<Button size="sm" onClick={openCreate}>Tạo phòng</Button>}
                  />
                ) : (
                  <ul className="space-y-2">
                    {d.rooms.map((r) => (
                      <RoomCard
                        key={r.id}
                        room={r}
                        meta={meta}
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

          <section aria-labelledby="rules" className="space-y-3">
            <h2 id="rules" className="font-display text-2xl font-semibold text-paper-50">
              Luật chơi
            </h2>
            <Card>
              <ol className="list-decimal space-y-2 pl-5 text-paper-200 marker:font-semibold marker:text-(color:--accent)">
                {meta.rules.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ol>
            </Card>
          </section>
        </div>

        <aside aria-labelledby="top" className="space-y-3">
          <div className="flex items-center justify-between">
            <CardTitle><span id="top">Bảng xếp hạng</span></CardTitle>
            <Link to={`/leaderboard/${meta.id}`} className="text-sm text-brass-300 hover:underline">
              Xem tất cả
            </Link>
          </div>
          <Card>
            <QueryBoundary query={board} compact skeleton={<SkeletonList rows={4} />}>
              {(d) =>
                d.entries.length === 0 ? (
                  <p className="py-6 text-center text-sm text-paper-400">Chưa có ai lên bảng.</p>
                ) : (
                  <LeaderboardTable entries={d.entries} metric={d.metric} limit={5} compact highlightUserId={user?.id} />
                )
              }
            </QueryBoundary>
          </Card>
        </aside>
      </div>

      {creating && <CreateRoomDialog meta={meta} open onClose={() => setCreating(false)} />}
      {actions.dialog}
    </div>
  )
}
