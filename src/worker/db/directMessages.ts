import type { DirectMessage, DmConversation } from '../../shared/api'
import { changesOf, rowsOf } from './util'
import { toUserPublic } from './users'

/** Latest messages kept per conversation (both directions together). */
export const DM_KEEP = 200
/** Messages returned by the first load of a thread. */
export const DM_PAGE = 50
export const DM_CONVERSATIONS = 50

interface MsgRow {
  id: number
  sender_id: number
  text: string
  created_at: number
}

const toMessage = (r: MsgRow): DirectMessage => ({ id: r.id, fromId: r.sender_id, text: r.text, createdAt: r.created_at })

/** Thread between two users: messages with id > after, oldest first; after = 0 returns the newest page. */
export async function listThread(db: D1Database, me: number, peer: number, after: number): Promise<DirectMessage[]> {
  const where = `((sender_id = ?1 AND recipient_id = ?2) OR (sender_id = ?2 AND recipient_id = ?1))`
  if (after > 0) {
    const res = await db
      .prepare(`SELECT id, sender_id, text, created_at FROM direct_messages WHERE ${where} AND id > ?3 ORDER BY id ASC LIMIT ${DM_KEEP}`)
      .bind(me, peer, after)
      .all<MsgRow>()
    return rowsOf<MsgRow>(res).map(toMessage)
  }
  const res = await db
    .prepare(`SELECT id, sender_id, text, created_at FROM direct_messages WHERE ${where} ORDER BY id DESC LIMIT ${DM_PAGE}`)
    .bind(me, peer)
    .all<MsgRow>()
  return rowsOf<MsgRow>(res).map(toMessage).reverse()
}

/** Inserts only when the sender has sent nothing inside the pacing window, then bumps the recipient's unread counter. */
export async function insertDm(
  db: D1Database,
  p: { from: number; to: number; text: string; now: number; paceMs: number }
): Promise<DirectMessage | null> {
  const row = await db
    .prepare(
      `INSERT INTO direct_messages (sender_id, recipient_id, text, created_at)
       SELECT ?1, ?2, ?3, ?4
       WHERE NOT EXISTS (SELECT 1 FROM direct_messages WHERE sender_id = ?1 AND created_at > ?5)
       RETURNING id, sender_id, text, created_at`
    )
    .bind(p.from, p.to, p.text, p.now, p.now - p.paceMs)
    .first<MsgRow>()
  if (!row) return null
  await db
    .prepare(
      `INSERT INTO dm_reads (user_id, peer_id, last_read_id, unread) VALUES (?1, ?2, 0, 1)
       ON CONFLICT (user_id, peer_id) DO UPDATE SET unread = unread + 1`
    )
    .bind(p.to, p.from)
    .run()
  return toMessage(row)
}

/**
 * Keeps only the newest DM_KEEP messages of a conversation. When something was pruned the unread counters
 * of both directions are recomputed, so they never count messages that no longer exist.
 */
export async function pruneThread(db: D1Database, a: number, b: number): Promise<void> {
  const res = await db
    .prepare(
      `DELETE FROM direct_messages
       WHERE ((sender_id = ?1 AND recipient_id = ?2) OR (sender_id = ?2 AND recipient_id = ?1)) AND id <=
         (SELECT id FROM direct_messages
          WHERE (sender_id = ?1 AND recipient_id = ?2) OR (sender_id = ?2 AND recipient_id = ?1)
          ORDER BY id DESC LIMIT 1 OFFSET ?3)`
    )
    .bind(a, b, DM_KEEP)
    .run()
  if (changesOf(res) === 0) return
  await db
    .prepare(
      `UPDATE dm_reads SET unread = (
         SELECT COUNT(*) FROM direct_messages m
         WHERE m.sender_id = dm_reads.peer_id AND m.recipient_id = dm_reads.user_id AND m.id > dm_reads.last_read_id)
       WHERE (user_id = ?1 AND peer_id = ?2) OR (user_id = ?2 AND peer_id = ?1)`
    )
    .bind(a, b)
    .run()
}

/**
 * Marks the peer's messages up to `upTo` (the last one the client displayed; default: all so far) as read and
 * recomputes the unread counter, so a message that arrived after the client's last fetch stays unread.
 */
export async function markRead(db: D1Database, me: number, peer: number, upTo = Number.MAX_SAFE_INTEGER): Promise<void> {
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO dm_reads (user_id, peer_id, last_read_id, unread) VALUES (?1, ?2, 0, 0)').bind(me, peer),
    db
      .prepare(
        `UPDATE dm_reads SET
           last_read_id = MAX(last_read_id, MIN(COALESCE((SELECT MAX(id) FROM direct_messages WHERE sender_id = ?2 AND recipient_id = ?1), 0), ?3)),
           unread = (SELECT COUNT(*) FROM direct_messages WHERE sender_id = ?2 AND recipient_id = ?1
                       AND id > MAX(last_read_id, MIN(COALESCE((SELECT MAX(id) FROM direct_messages WHERE sender_id = ?2 AND recipient_id = ?1), 0), ?3)))
         WHERE user_id = ?1 AND peer_id = ?2`
      )
      .bind(me, peer, upTo),
  ])
}

export async function countUnread(db: D1Database, me: number): Promise<number> {
  const row = await db.prepare('SELECT COALESCE(SUM(unread), 0) AS n FROM dm_reads WHERE user_id = ?').bind(me).first<{ n: number }>()
  return row?.n ?? 0
}

interface ConvRow extends MsgRow {
  recipient_id: number
  peer: number
  username: string
  display_name: string
  avatar_color: string
  user_created_at: number
  unread: number
}

/** The caller's conversations, most recently active first, each with its last message and unread count. */
export async function listConversations(db: D1Database, me: number): Promise<DmConversation[]> {
  const res = await db
    .prepare(
      `WITH c AS (
         SELECT peer, MAX(id) AS last_id FROM (
           SELECT recipient_id AS peer, id FROM direct_messages WHERE sender_id = ?1
           UNION ALL
           SELECT sender_id AS peer, id FROM direct_messages WHERE recipient_id = ?1
         ) GROUP BY peer ORDER BY last_id DESC LIMIT ${DM_CONVERSATIONS}
       )
       SELECT c.peer, m.id, m.sender_id, m.text, m.created_at, u.username, u.display_name, u.avatar_color,
              u.created_at AS user_created_at,
              COALESCE((SELECT r.unread FROM dm_reads r WHERE r.user_id = ?1 AND r.peer_id = c.peer), 0) AS unread
       FROM c INNER JOIN direct_messages m ON m.id = c.last_id INNER JOIN users u ON u.id = c.peer
       ORDER BY c.last_id DESC`
    )
    .bind(me)
    .all<ConvRow>()
  return rowsOf<ConvRow>(res).map((r) => ({
    peer: toUserPublic({ id: r.peer, username: r.username, display_name: r.display_name, avatar_color: r.avatar_color, created_at: r.user_created_at }),
    last: toMessage(r),
    unread: r.unread,
  }))
}
