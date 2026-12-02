import type { ChatMessage } from '../../shared/api'
import { rowsOf } from './util'
import { toUserPublic } from './users'

/** Latest messages kept per room. */
export const CHAT_KEEP = 200
/** Messages returned by one read. */
export const CHAT_PAGE = 50

interface ChatRow {
  id: number
  text: string
  created_at: number
  user_id: number
  username: string
  display_name: string
  avatar_color: string
  user_created_at: number
}

function toMessage(r: ChatRow): ChatMessage {
  return {
    id: r.id,
    text: r.text,
    createdAt: r.created_at,
    user: toUserPublic({
      id: r.user_id,
      username: r.username,
      display_name: r.display_name,
      avatar_color: r.avatar_color,
      created_at: r.user_created_at,
    }),
  }
}

const SELECT = `SELECT m.id, m.text, m.created_at, m.user_id, u.username, u.display_name, u.avatar_color,
    u.created_at AS user_created_at
  FROM chat_messages m INNER JOIN users u ON u.id = m.user_id`

/** Messages with id > after, oldest first; the first load (after = 0) returns the newest page. */
export async function listMessages(db: D1Database, roomId: number, after: number): Promise<ChatMessage[]> {
  if (after > 0) {
    const res = await db
      .prepare(`${SELECT} WHERE m.room_id = ? AND m.id > ? ORDER BY m.id ASC LIMIT ${CHAT_KEEP}`)
      .bind(roomId, after)
      .all<ChatRow>()
    return rowsOf<ChatRow>(res).map(toMessage)
  }
  const res = await db
    .prepare(`${SELECT} WHERE m.room_id = ? ORDER BY m.id DESC LIMIT ${CHAT_PAGE}`)
    .bind(roomId)
    .all<ChatRow>()
  return rowsOf<ChatRow>(res).map(toMessage).reverse()
}

/**
 * One atomic statement: inserts only when the user has no message in the room inside the pacing
 * window. Returns the new id, or null when paced out.
 */
export async function insertMessage(
  db: D1Database,
  p: { roomId: number; userId: number; text: string; now: number; paceMs: number }
): Promise<number | null> {
  const row = await db
    .prepare(
      `INSERT INTO chat_messages (room_id, user_id, text, created_at)
       SELECT ?1, ?2, ?3, ?4
       WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE room_id = ?1 AND user_id = ?2 AND created_at > ?5)
       RETURNING id`
    )
    .bind(p.roomId, p.userId, p.text, p.now, p.now - p.paceMs)
    .first<{ id: number }>()
  return row?.id ?? null
}

export async function getMessage(db: D1Database, id: number): Promise<ChatMessage | null> {
  const row = await db.prepare(`${SELECT} WHERE m.id = ?`).bind(id).first<ChatRow>()
  return row ? toMessage(row) : null
}

/** Keeps only the newest CHAT_KEEP messages of a room. */
export async function pruneMessages(db: D1Database, roomId: number): Promise<void> {
  await db
    .prepare(
      `DELETE FROM chat_messages WHERE room_id = ?1 AND id <=
         (SELECT id FROM chat_messages WHERE room_id = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)`
    )
    .bind(roomId, CHAT_KEEP)
    .run()
}

export async function wipeMessages(db: D1Database, roomId: number): Promise<void> {
  await db.prepare('DELETE FROM chat_messages WHERE room_id = ?').bind(roomId).run()
}

/** Newest message id of a room (0 when empty): an index seek, cheap enough for every room sync. */
export async function lastMessageId(db: D1Database, roomId: number): Promise<number> {
  const row = await db.prepare('SELECT MAX(id) AS id FROM chat_messages WHERE room_id = ?').bind(roomId).first<{ id: number | null }>()
  return row?.id ?? 0
}
