import { useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { api } from '../lib/api'
import { useGameMeta } from '../lib/games'
import { usePolling } from '../lib/usePolling'
import { LinkButton } from '../ui'
import { DoorIcon } from '../ui/icons'

/** Slim banner reminding a logged-in player that they are seated in a room (locked while a match runs). */
export function CurrentRoomBanner() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const { data } = usePolling((signal) => api.myRoom({ signal }), 15_000, { key: user ? `u${user.id}|${pathname}` : 'none', enabled: !!user })
  const room = data?.room ?? null
  const meta = useGameMeta(room?.gameId)
  if (!user || !room || pathname === `/rooms/${room.id}`) return null
  return (
    <div className="border-b border-brass-500/30 bg-brass-400/10">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2 text-sm">
        <DoorIcon size={18} className="text-brass-400" />
        <p className="min-w-0 flex-1 text-paper-100">
          {data?.locked ? 'Bạn đang trong trận ' : 'Bạn đang ở phòng '}
          <strong className="font-semibold text-brass-300">{room.name}</strong>
          {meta ? ` (${meta.name})` : ''}.
        </p>
        <LinkButton to={`/rooms/${room.id}`} size="sm" variant="primary">
          {data?.locked ? 'Quay lại trận' : 'Vào phòng'}
        </LinkButton>
      </div>
    </div>
  )
}
