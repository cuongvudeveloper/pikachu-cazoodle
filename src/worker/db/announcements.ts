import type { Announcement } from '../../shared/api'
import { rowsOf } from './util'

/** Newest announcements returned to the client. */
export const ANNOUNCEMENTS_LIMIT = 50

interface AnnouncementRow {
  id: number
  title: string
  body: string
  published_at: number
}

const toAnnouncement = (r: AnnouncementRow): Announcement => ({
  id: r.id,
  title: r.title,
  body: r.body,
  publishedAt: r.published_at,
})

/** Newest announcements plus, for a signed-in caller, the highest id they have opened (one round trip). */
export async function listAnnouncements(
  db: D1Database,
  userId: number | null,
): Promise<{ announcements: Announcement[]; seenId: number | null }> {
  const list = db.prepare('SELECT id, title, body, published_at FROM announcements ORDER BY id DESC LIMIT ?').bind(ANNOUNCEMENTS_LIMIT)
  if (userId === null) return { announcements: rowsOf<AnnouncementRow>(await list.all()).map(toAnnouncement), seenId: null }
  const [rows, seen] = await db.batch([
    list,
    db.prepare('SELECT announcements_seen_id AS seen FROM users WHERE id = ?').bind(userId),
  ])
  return {
    announcements: rowsOf<AnnouncementRow>(rows).map(toAnnouncement),
    seenId: rowsOf<{ seen: number }>(seen)[0]?.seen ?? 0,
  }
}

/**
 * Records that the user opened announcements up to `upTo`. Only ever moves forward and never past the
 * newest existing id, so a too-large value cannot hide announcements published later.
 */
export async function markAnnouncementsSeen(db: D1Database, userId: number, upTo: number): Promise<void> {
  const target = 'MIN(?1, (SELECT COALESCE(MAX(id), 0) FROM announcements))'
  await db
    .prepare(`UPDATE users SET announcements_seen_id = ${target} WHERE id = ?2 AND announcements_seen_id < ${target}`)
    .bind(upTo, userId)
    .run()
}
