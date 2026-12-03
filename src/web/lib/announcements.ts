// Site-wide announcements: polling, the unread count and "mark as seen". Signed-in users keep their
// seen marker on the server (users.announcements_seen_id); visitors keep it in localStorage.
import { useCallback, useState } from 'react'
import type { Announcement } from '../../shared/api'
import { api } from './api'
import { useAuth } from './auth'
import { usePolling } from './usePolling'

export const ANNOUNCEMENTS_STORAGE_KEY = 'cazoodle:announcements-seen'
/** New announcements are rare: a slow poll is enough for the badge to appear without a reload. */
export const ANNOUNCEMENTS_POLL_MS = 60_000

/** Number of announcements newer than the seen marker. */
export function countUnread(announcements: readonly Announcement[], seenId: number): number {
  return announcements.reduce((n, a) => (a.id > seenId ? n + 1 : n), 0)
}

/** Highest id in the list (0 when empty). */
export function newestId(announcements: readonly Announcement[]): number {
  return announcements.reduce((max, a) => Math.max(max, a.id), 0)
}

function readStoredSeen(): number {
  try {
    const n = Number(localStorage.getItem(ANNOUNCEMENTS_STORAGE_KEY))
    return Number.isSafeInteger(n) && n > 0 ? n : 0
  } catch {
    return 0
  }
}

function storeSeen(id: number): void {
  try {
    localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, String(id))
  } catch {
    // Storage unavailable (private mode): the badge simply comes back on the next visit.
  }
}

export interface AnnouncementsState {
  announcements: Announcement[] | undefined
  error: unknown
  /** Highest id the user has opened. */
  seenId: number
  unread: number
  /** Marks everything currently listed as seen (no-op when nothing is unread). */
  markSeen: () => void
}

export function useAnnouncements(): AnnouncementsState {
  const { user, loading } = useAuth()
  const key = loading ? 'pending' : user ? `user:${user.id}` : 'guest'
  const { data, error } = usePolling((signal) => api.announcements({ signal }), ANNOUNCEMENTS_POLL_MS, {
    key,
    enabled: !loading,
  })
  // Marker set by this tab ahead of the next poll; keyed so it never leaks across a login switch.
  const [local, setLocal] = useState<{ key: string; seen: number }>({ key: '', seen: 0 })

  const announcements = data?.announcements
  const remote = data ? (data.seenId ?? readStoredSeen()) : 0
  const seenId = Math.max(remote, local.key === key ? local.seen : 0)
  const unread = announcements ? countUnread(announcements, seenId) : 0

  const markSeen = useCallback(() => {
    if (!announcements || unread === 0) return
    const upTo = newestId(announcements)
    setLocal({ key, seen: upTo })
    if (user) void api.announcementsSeen({ upTo }).catch(() => undefined)
    else storeSeen(upTo)
  }, [announcements, unread, key, user])

  return { announcements, error, seenId, unread, markSeen }
}
