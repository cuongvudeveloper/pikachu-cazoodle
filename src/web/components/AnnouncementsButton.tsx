import { useEffect, useState } from 'react'
import { useAnnouncements } from '../lib/announcements'
import { cx } from '../lib/cx'
import { formatDate } from '../lib/format'
import { Badge, IconButton, Modal, Spinner } from '../ui'
import { BellIcon } from '../ui/icons'
import { CountBadge } from './social/CountBadge'

/** Nav bell: unread badge for announcements newer than the user's seen marker; opening the panel clears it. */
export function AnnouncementsButton() {
  const { announcements, error, seenId, unread, markSeen } = useAnnouncements()
  const [open, setOpen] = useState(false)
  // Marker at the moment the panel opened, so the items that were new stay highlighted while it is open.
  const [newAbove, setNewAbove] = useState(0)

  // Everything listed while the panel is open counts as seen, including announcements arriving meanwhile.
  useEffect(() => {
    if (open && unread > 0) markSeen()
  }, [open, unread, markSeen])

  return (
    <div className="relative">
      <IconButton
        label={unread > 0 ? `Thông báo (${unread} chưa xem)` : 'Thông báo'}
        aria-pressed={open}
        className={cx(open && 'bg-ink-700 text-brass-300')}
        onClick={() => {
          setNewAbove(seenId)
          setOpen(true)
        }}
      >
        <BellIcon size={20} />
      </IconButton>
      <CountBadge count={unread} />
      <Modal open={open} onClose={() => setOpen(false)} title="Thông báo" description="Tin mới và tính năng mới của Cazoodle" variant="drawer">
        {announcements === undefined ? (
          error ? (
            <p className="text-sm text-paper-300">Chưa tải được thông báo. Bạn thử lại sau nhé.</p>
          ) : (
            <div className="grid place-items-center py-8">
              <Spinner label="Đang tải thông báo…" />
            </div>
          )
        ) : announcements.length === 0 ? (
          <p className="text-sm text-paper-300">Chưa có thông báo nào.</p>
        ) : (
          <ul className="space-y-3">
            {announcements.map((a) => (
              <li
                key={a.id}
                className={cx(
                  'rounded-card border p-4',
                  a.id > newAbove ? 'border-brass-400/40 bg-brass-400/5' : 'border-ink-700 bg-ink-800',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold text-paper-50">{a.title}</h3>
                  {a.id > newAbove && <Badge tone="lacquer">Mới</Badge>}
                </div>
                <p className="mt-0.5 text-xs text-paper-400">{formatDate(a.publishedAt)}</p>
                {a.body && <p className="mt-2 text-sm whitespace-pre-line text-paper-200">{a.body}</p>}
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  )
}
