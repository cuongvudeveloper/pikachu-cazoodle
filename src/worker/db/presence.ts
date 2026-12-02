import type { OnlineUser } from '../../shared/api'
import { placeholders, rowsOf } from './util'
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
  created_at: number
}
interface ActivityRow {
  user_id: number
  room_id: number
  game_id: string
  status: string
  name: string
}

/** Users seen within PRESENCE_MS (most recent first) with the open room each is currently in, if any. */
export async function listOnline(db: D1Database, now: number): Promise<OnlineUser[]> {
  const res = await db
    .prepare(
      `SELECT id, username, display_name, avatar_color, created_at FROM users
       WHERE last_seen_at > ? ORDER BY last_seen_at DESC LIMIT ${ONLINE_LIMIT}`
    )
    .bind(now - PRESENCE_MS)
    .all<UserRow>()
  const users = rowsOf<UserRow>(res)
  if (users.length === 0) return []
  const act = await db
    .prepare(
      `SELECT m.user_id, r.id AS room_id, r.game_id, r.status, r.name
       FROM room_members m INNER JOIN rooms r ON r.id = m.room_id
       WHERE r.status IN ('waiting', 'playing') AND m.user_id IN (${placeholders(users.length)})
       ORDER BY m.joined_at ASC`
    )
    .bind(...users.map((u) => u.id))
    .all<ActivityRow>()
  const byUser = new Map<number, ActivityRow>()
  for (const a of rowsOf<ActivityRow>(act)) byUser.set(a.user_id, a) // latest joined wins
  return users.map((u) => {
    const a = byUser.get(u.id)
    return {
      user: toUserPublic(u),
      room: a ? { id: a.room_id, gameId: a.game_id as never, name: a.name, status: a.status as 'waiting' | 'playing' } : null,
    }
  })
}
