import type { OnlineUser } from '../../shared/api'
import { rowsOf } from './util'
import { toUserPublic } from './users'

/** A user counts as online when last seen this recently (clients poll every 20-45 s; the touch gap adds up to 45 s). */
export const PRESENCE_MS = 120_000
/** `users.last_seen_at` is written at most this often per user (any authenticated request touches it). */
export const TOUCH_GAP_MS = 45_000
export const ONLINE_LIMIT = 100

interface UserRow {
  id: number
  username: string
  display_name: string
  avatar_color: string
  avatar_updated_at: number | null
  created_at: number
}
interface ActivityRow {
  user_id: number
  room_id: number
  game_id: string
  status: string
  name: string
  role: string
}

/**
 * Users seen within PRESENCE_MS (most recent first) with the open room each is currently in, if any, plus
 * the caller's unread DM total. One D1 round trip: the activity lookup selects its users with the same
 * indexed subquery instead of waiting for the first result (idx_users_last_seen, migration 0003).
 */
export async function listOnline(
  db: D1Database,
  now: number,
  viewerId: number
): Promise<{ users: OnlineUser[]; unreadDm: number }> {
  const since = now - PRESENCE_MS
  const [userRes, actRes, unreadRes] = await db.batch([
    db
      .prepare(
        `SELECT id, username, display_name, avatar_color, avatar_updated_at, created_at FROM users
         WHERE last_seen_at > ? ORDER BY last_seen_at DESC LIMIT ${ONLINE_LIMIT}`
      )
      .bind(since),
    db
      .prepare(
        `SELECT m.user_id, m.role, r.id AS room_id, r.game_id, r.status, r.name
         FROM room_members m INNER JOIN rooms r ON r.id = m.room_id
         WHERE r.status IN ('waiting', 'playing') AND m.user_id IN (
           SELECT id FROM users WHERE last_seen_at > ?1 ORDER BY last_seen_at DESC LIMIT ${ONLINE_LIMIT})
         ORDER BY m.joined_at ASC`
      )
      .bind(since),
    db.prepare('SELECT COALESCE(SUM(unread), 0) AS n FROM dm_reads WHERE user_id = ?').bind(viewerId),
  ])
  const unreadDm = rowsOf<{ n: number }>(unreadRes!)[0]?.n ?? 0
  const byUser = new Map<number, ActivityRow>()
  for (const a of rowsOf<ActivityRow>(actRes!)) byUser.set(a.user_id, a) // latest joined wins
  const users = rowsOf<UserRow>(userRes!).map((u) => {
    const a = byUser.get(u.id)
    return {
      user: toUserPublic(u),
      room: a
        ? {
            id: a.room_id,
            gameId: a.game_id as never,
            name: a.name,
            status: a.status as 'waiting' | 'playing',
            role: a.role as 'player' | 'spectator',
          }
        : null,
    }
  })
  return { users, unreadDm }
}
