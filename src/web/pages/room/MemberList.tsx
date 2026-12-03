import { Link } from 'react-router-dom'
import type { RoomMember, RoomView } from '../../../shared/api'
import type { GameMeta } from '../../../shared/games/types'
import { useSocial } from '../../components/social/SocialProvider'
import { cx } from '../../lib/cx'
import { WEB_GAMES } from '../../games'
import { Avatar, Badge, IconButton, Tooltip } from '../../ui'
import { ChatIcon, CrownIcon, EyeIcon, XIcon } from '../../ui/icons'

const STATE_LABEL = { ready: 'Sẵn sàng', playing: 'Đang chơi', eliminated: 'Bị loại' } as const

/** Members of a room with owner crown, online dot, role, chosen token and optional game progress. */
export function MemberList({
  room,
  meta,
  myUserId,
  canKick,
  onKick,
  showProgress,
}: {
  room: RoomView
  meta: GameMeta | undefined
  myUserId: number | null
  canKick?: (m: RoomMember) => boolean
  onKick?: (m: RoomMember) => void
  showProgress?: boolean
}) {
  const { openDm } = useSocial()
  const Progress = showProgress ? WEB_GAMES[room.gameId].MemberProgress : undefined
  const members = [...room.members].sort(
    (a, b) => Number(b.user.id === room.ownerId) - Number(a.user.id === room.ownerId) || (a.role === b.role ? a.joinedAt - b.joinedAt : a.role === 'player' ? -1 : 1),
  )
  return (
    <ul className="divide-y divide-ink-700/70">
      {members.map((m) => {
        const isOwner = m.user.id === room.ownerId
        const choice = meta?.memberChoice?.options.find((o) => o.id === m.choice)
        return (
          <li key={m.user.id} className={cx('flex items-center gap-3 py-2.5', m.state === 'eliminated' && 'opacity-60')}>
            <Avatar user={m.user} online={m.online} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <Link to={`/u/${encodeURIComponent(m.user.username)}`} className="truncate font-semibold text-paper-50 hover:text-brass-300">
                  {m.user.displayName}
                </Link>
                {m.user.id === myUserId && <span className="text-xs text-paper-400">(bạn)</span>}
                {isOwner && (
                  <span title="Chủ phòng" className="text-brass-400">
                    <CrownIcon size={15} />
                    <span className="sr-only">Chủ phòng</span>
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                {m.role === 'spectator' ? (
                  <Badge tone="neutral">
                    <EyeIcon size={12} /> Người xem
                  </Badge>
                ) : room.status === 'playing' ? (
                  <Badge tone={m.state === 'eliminated' ? 'lacquer' : 'jade'}>{STATE_LABEL[m.state]}</Badge>
                ) : isOwner ? (
                  <Badge tone="brass">Người chơi</Badge>
                ) : m.ready ? (
                  <Badge tone="jade">Sẵn sàng</Badge>
                ) : (
                  <Badge tone="neutral">Chưa sẵn sàng</Badge>
                )}
                {choice && (
                  <span
                    className="inline-flex items-center gap-1 rounded-chip bg-ink-800 px-1.5 py-0.5 text-xs text-paper-200"
                    title={choice.label}
                  >
                    <span aria-hidden="true" className="inline-block size-2.5 rounded-full" style={{ backgroundColor: choice.color ?? '#b3ad9d' }} />
                    {choice.label}
                  </span>
                )}
              </div>
            </div>
            {Progress && m.role === 'player' && <Progress member={m} room={room} />}
            {myUserId !== null && m.user.id !== myUserId && (
              <IconButton label={`Nhắn tin cho ${m.user.displayName}`} size="sm" onClick={() => openDm(m.user)}>
                <ChatIcon size={16} />
              </IconButton>
            )}
            {canKick?.(m) && onKick && (
              <Tooltip text="Mời ra khỏi phòng">
                <IconButton label={`Mời ${m.user.displayName} ra khỏi phòng`} size="sm" tone="danger" onClick={() => onKick(m)}>
                  <XIcon size={16} />
                </IconButton>
              </Tooltip>
            )}
          </li>
        )
      })}
    </ul>
  )
}
