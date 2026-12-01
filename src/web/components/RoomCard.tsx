import { Link } from 'react-router-dom'
import type { RoomSummary } from '../../shared/api'
import type { GameMeta } from '../../shared/games/types'
import { accentStyle } from '../lib/accent'
import { formatMinutes } from '../lib/format'
import { Avatar, Badge, Button } from '../ui'
import { ClockIcon, EyeIcon, LockIcon, UsersIcon } from '../ui/icons'
import { ROOM_STATUS_LABEL, ROOM_STATUS_TONE } from './status'

/** One row of the room list. Accent colour comes from the room's game. */
export function RoomCard({
  room,
  meta,
  onJoin,
  onSpectate,
  busy,
}: {
  room: RoomSummary
  meta: GameMeta | undefined
  onJoin: () => void
  onSpectate: () => void
  busy?: boolean
}) {
  const full = room.players >= room.maxPlayers
  const canJoin = room.status === 'waiting' && !full
  return (
    <li
      style={accentStyle(meta?.accent ?? '#e1b75a')}
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-ink-700 border-l-4 border-l-(--accent) bg-ink-850 px-4 py-3 transition-colors hover:bg-ink-800"
    >
      <div className="grid size-11 place-items-center rounded-control bg-ink-900 text-2xl" aria-hidden="true">
        {meta?.icon ?? '🎲'}
      </div>
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/rooms/${room.id}`} className="truncate font-semibold text-paper-50 hover:text-brass-300">
            {room.name}
          </Link>
          {room.hasPassword && (
            <span title="Phòng có mật khẩu" className="text-paper-300">
              <LockIcon size={14} />
              <span className="sr-only">Có mật khẩu</span>
            </span>
          )}
          <Badge tone={ROOM_STATUS_TONE[room.status]}>{ROOM_STATUS_LABEL[room.status]}</Badge>
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-paper-300">
          <span>{meta?.name ?? room.gameId}</span>
          {room.owner && (
            <span className="inline-flex items-center gap-1.5">
              <Avatar user={room.owner} size="xs" /> {room.owner.displayName}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <UsersIcon size={14} /> {room.players}/{room.maxPlayers}
          </span>
          {room.spectators > 0 && (
            <span className="inline-flex items-center gap-1">
              <EyeIcon size={14} /> {room.spectators}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <ClockIcon size={14} /> {formatMinutes(room.durationMinutes)}
          </span>
        </p>
      </div>
      <div className="flex gap-2">
        {room.status !== 'finished' && (
          <Button variant="ghost" size="sm" iconLeft={<EyeIcon size={16} />} onClick={onSpectate} disabled={busy}>
            Xem
          </Button>
        )}
        {canJoin ? (
          <Button variant="accent" size="sm" onClick={onJoin} loading={busy}>
            Tham gia
          </Button>
        ) : (
          <Link
            to={`/rooms/${room.id}`}
            className="inline-flex h-8 items-center rounded-control bg-ink-700 px-3 text-sm font-semibold text-paper-50 ring-1 ring-ink-600 ring-inset hover:bg-ink-600"
          >
            Chi tiết
          </Link>
        )}
      </div>
    </li>
  )
}
