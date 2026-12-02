import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { parseGifMessage } from '../../../shared/giphy'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { timeAgo } from '../../lib/format'
import { usePolling } from '../../lib/usePolling'
import { Avatar, EmptyState, IconButton, Skeleton } from '../../ui'
import { ChevronRightIcon, XIcon } from '../../ui/icons'
import { CountBadge } from './CountBadge'
import { DmThread } from './DmThread'
import { useSocial } from './SocialProvider'

function ConversationList() {
  const { openDm } = useSocial()
  const q = usePolling((signal) => api.dmList({ signal }), 5000, { key: 'dm-list' })
  const list = q.data?.conversations
  if (!list) {
    return q.error ? (
      <p className="p-4 text-center text-sm text-paper-400">Không tải được tin nhắn. Đang thử lại…</p>
    ) : (
      <div className="space-y-2 p-3">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
    )
  }
  if (list.length === 0) {
    return (
      <div className="p-4">
        <EmptyState title="Chưa có tin nhắn riêng nào" description="Mở danh sách người đang trực tuyến rồi bấm biểu tượng tin nhắn để bắt đầu." />
      </div>
    )
  }
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto">
      {list.map((c) => (
        <li key={c.peer.id}>
          <button type="button" onClick={() => openDm(c.peer)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-ink-700">
            <Avatar user={c.peer} size="md" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold text-paper-50">{c.peer.displayName}</span>
                <span className="shrink-0 text-[11px] text-paper-400">{timeAgo(c.last.createdAt)}</span>
              </span>
              <span className="block truncate text-xs text-paper-300">
                {c.last.fromId !== c.peer.id && 'Bạn: '}
                {parseGifMessage(c.last.text) ? 'GIF' : c.last.text}
              </span>
            </span>
            {c.unread > 0 && (
              <span className="relative size-5">
                <CountBadge count={c.unread} className="static" />
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Floating messenger-style panel: conversation list or one thread. Full-width sheet on phones. */
export function DmDock() {
  const { user } = useAuth()
  const { dmOpen, dmPeer, openDm, closeDm } = useSocial()
  const ref = useRef<HTMLElement>(null)
  const shown = !!user && dmOpen
  useEffect(() => {
    if (!shown) return
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDm()
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (trigger?.isConnected) trigger.focus()
    }
  }, [shown, closeDm])
  if (!shown) return null
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="Tin nhắn riêng"
      className="fixed inset-x-2 focus:outline-none bottom-2 z-[60] flex h-[min(32rem,75dvh)] max-sm:h-[50dvh] animate-pop-in flex-col overflow-hidden rounded-card border border-ink-600 bg-ink-850 shadow-float sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-96"
    >
      <header className="flex items-center gap-2 border-b border-ink-700 px-3 py-2.5">
        {dmPeer ? (
          <>
            <IconButton label="Quay lại danh sách" size="sm" onClick={() => openDm(null)}>
              <ChevronRightIcon size={16} className="rotate-180" />
            </IconButton>
            <Avatar user={dmPeer} size="sm" />
            <Link to={`/u/${encodeURIComponent(dmPeer.username)}`} onClick={closeDm} className="min-w-0 flex-1 truncate text-sm font-semibold text-paper-50 hover:text-brass-300">
              {dmPeer.displayName}
            </Link>
          </>
        ) : (
          <h2 className="flex-1 font-display text-base font-semibold text-paper-50">Tin nhắn riêng</h2>
        )}
        <IconButton label="Đóng tin nhắn riêng" size="sm" onClick={closeDm}>
          <XIcon size={16} />
        </IconButton>
      </header>
      {dmPeer ? <DmThread key={dmPeer.id} peer={dmPeer} /> : <ConversationList />}
    </section>
  )
}
