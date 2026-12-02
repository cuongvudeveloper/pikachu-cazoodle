import { useState } from 'react'
import { api } from '../lib/api'
import { useGames } from '../lib/games'
import { usePolling } from '../lib/usePolling'
import { QueryBoundary } from '../components/QueryBoundary'
import { RoomCard } from '../components/RoomCard'
import { useRoomActions } from '../components/useRoomActions'
import { EmptyState, LinkButton, PageHeader, SkeletonList, Tabs } from '../ui'
import { DoorIcon } from '../ui/icons'

type StatusFilter = 'open' | 'playing' | 'finished'
const STATUS_TABS = [
  { value: 'open', label: 'Đang mở' },
  { value: 'playing', label: 'Đang chơi' },
  { value: 'finished', label: 'Đã xong' },
] as const

export function Component() {
  const { games } = useGames()
  const [game, setGame] = useState<string>('all')
  const [status, setStatus] = useState<StatusFilter>('open')
  const actions = useRoomActions()
  const gameFilter = games.find((g) => g.id === game)?.id
  const q = usePolling((signal) => api.rooms({ game: gameFilter, status }, { signal }), 4_000, { key: `${game}|${status}` })

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <PageHeader
        eyebrow="Sảnh"
        title="Tất cả phòng"
        description="Vào chơi ở một phòng đang chờ, hoặc vào xem các trận đang diễn ra."
        actions={<LinkButton to="/games">Tạo phòng mới</LinkButton>}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label="Lọc theo trạng thái"
          items={STATUS_TABS}
          value={status}
          onChange={setStatus}
        />
        <Tabs
          label="Lọc theo trò chơi"
          items={[{ value: 'all', label: 'Tất cả trò chơi' }, ...games.map((g) => ({ value: g.id as string, label: `${g.icon} ${g.name}` }))]}
          value={game}
          onChange={setGame}
        />
      </div>
      <QueryBoundary query={q} skeleton={<SkeletonList rows={5} />} errorTitle="Không tải được danh sách phòng">
        {(d) =>
          d.rooms.length === 0 ? (
            <EmptyState
              icon={<DoorIcon />}
              title={status === 'open' ? 'Không có phòng nào đang mở' : status === 'playing' ? 'Chưa có trận nào đang diễn ra' : 'Chưa có trận nào kết thúc'}
              description="Thử đổi bộ lọc, hoặc tự mở một phòng mới."
              action={<LinkButton to="/games" size="sm">Tạo phòng</LinkButton>}
            />
          ) : (
            <ul className="space-y-2" aria-live="polite">
              {d.rooms.map((r) => (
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
      {actions.dialog}
    </div>
  )
}
