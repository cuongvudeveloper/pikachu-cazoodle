import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { useGames } from '../../lib/games'
import { Avatar, IconButton } from '../../ui'
import { ChatIcon, UsersIcon } from '../../ui/icons'
import { CountBadge } from './CountBadge'
import { useSocial } from './SocialProvider'

/** Nav icon with the online count; opens a popover listing who is online and what they are doing. */
export function OnlineMenu() {
  const { user } = useAuth()
  const { online, openDm } = useSocial()
  const { get } = useGames()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      ref.current?.querySelector('button')?.focus()
    }
    popRef.current?.focus()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!user) return null
  return (
    <div className="relative" ref={ref}>
      <IconButton label={`Đang trực tuyến: ${online.length} người`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <UsersIcon size={20} />
      </IconButton>
      <CountBadge count={online.length} tone="jade" />
      {open && (
        <div
          ref={popRef}
          tabIndex={-1}
          role="dialog"
          aria-label="Người đang trực tuyến"
          className="fixed focus:outline-none top-(--nav-h) right-2 left-2 z-40 mt-1 animate-pop-in rounded-card border border-ink-600 bg-ink-800 p-1.5 shadow-float sm:absolute sm:top-full sm:right-0 sm:left-auto sm:w-80"
        >
          <h2 className="px-3 py-2 font-display text-sm font-semibold text-paper-50">Đang trực tuyến ({online.length})</h2>
          {online.length === 0 ? (
            <p className="px-3 py-4 text-center text-sm text-paper-400">Chưa có ai trực tuyến.</p>
          ) : (
            <ul className="max-h-[60dvh] overflow-y-auto">
              {online.map(({ user: u, room }) => {
                const meta = room ? get(room.gameId) : undefined
                const self = u.id === user.id
                return (
                  <li key={u.id} className="flex items-center gap-2.5 rounded-chip px-3 py-2 hover:bg-ink-700">
                    <Avatar user={u} size="sm" online />
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/u/${encodeURIComponent(u.username)}`}
                        onClick={() => setOpen(false)}
                        className="block truncate text-sm font-semibold text-paper-50 hover:text-brass-300"
                      >
                        {u.displayName}
                        {self && <span className="font-normal text-paper-400"> (bạn)</span>}
                      </Link>
                      {room ? (
                        <Link
                          to={`/rooms/${room.id}`}
                          onClick={() => setOpen(false)}
                          className="block truncate text-xs text-paper-300 hover:text-brass-300"
                        >
                          {room.role === 'spectator' ? 'đang xem' : room.status === 'playing' ? 'đang chơi' : 'đang chờ'} {meta?.name ?? room.gameId}
                        </Link>
                      ) : (
                        <p className="text-xs text-paper-400">đang ở sảnh</p>
                      )}
                    </div>
                    {!self && (
                      <IconButton
                        label={`Nhắn tin cho ${u.displayName}`}
                        size="sm"
                        onClick={() => {
                          setOpen(false)
                          openDm(u)
                        }}
                      >
                        <ChatIcon size={16} />
                      </IconButton>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
