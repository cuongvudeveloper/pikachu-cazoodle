import type { DirectMessage, DmConversation } from '../../shared/api'
import { rowsOf } from './util'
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

const THREAD_WHERE = `((sender_id = ?1 AND recipient_id = ?2) OR (sender_id = ?2 AND recipient_id = ?1))`

function threadStatement(db: D1Database, me: number, peer: number, after: number): D1PreparedStatement {
  if (after > 0) {
    return db
      .prepare(`SELECT id, sender_id, text, created_at FROM direct_messages WHERE ${THREAD_WHERE} AND id > ?3 ORDER BY id ASC LIMIT ${DM_KEEP}`)
      .bind(me, peer, after)
  }
  return db
    .prepare(`SELECT id, sender_id, text, created_at FROM direct_messages WHERE ${THREAD_WHERE} ORDER BY id DESC LIMIT ${DM_PAGE}`)
    .bind(me, peer)
}

interface PeerRow {
  id: number
  username: string
  display_name: string
  avatar_color: string
  avatar_updated_at: number | null
  created_at: number
}

/**
 * Thread between two users (messages with id > after, oldest first; after = 0 returns the newest page)
 * together with the peer's public row, in ONE round trip. `peer` is null when the user does not exist.
 */
export async function loadThread(
  db: D1Database,
  me: number,
  peerId: number,
  after: number
): Promise<{ peer: PeerRow | null; messages: DirectMessage[] }> {
  const [peerRes, msgRes] = await db.batch([
    db.prepare('SELECT id, username, display_name, avatar_color, avatar_updated_at, created_at FROM users WHERE id = ?').bind(peerId),
    threadStatement(db, me, peerId, after),
  ])
  const rows = rowsOf<MsgRow>(msgRes!).map(toMessage)
  return { peer: rowsOf<PeerRow>(peerRes!)[0] ?? null, messages: after > 0 ? rows : rows.reverse() }
}

/**
 * Sends a message in one batch: insert (only when the sender has sent nothing inside the pacing window and
 * the recipient exists), bump the recipient's unread counter, trim the conversation to DM_KEEP and, when
 * something was trimmed, recompute both unread counters so they never count messages that no longer exist.
 * The follow-up statements are guarded on `changes()` of the statement right before them.
 * Returns null when nothing was inserted (paced out or unknown recipient).
 */
export async function insertDm(
  db: D1Database,
  p: { from: number; to: number; text: string; now: number; paceMs: number }
): Promise<DirectMessage | null> {
  const res = await db.batch([
    db
      .prepare(
        `INSERT INTO direct_messages (sender_id, recipient_id, text, created_at)
         SELECT ?1, ?2, ?3, ?4
         WHERE NOT EXISTS (SELECT 1 FROM direct_messages WHERE sender_id = ?1 AND created_at > ?5)
           AND EXISTS (SELECT 1 FROM users WHERE id = ?2)
         RETURNING id, sender_id, text, created_at`
      )
      .bind(p.from, p.to, p.text, p.now, p.now - p.paceMs),
    db
      .prepare(
        `INSERT INTO dm_reads (user_id, peer_id, last_read_id, unread) SELECT ?1, ?2, 0, 1 WHERE changes() > 0
         ON CONFLICT (user_id, peer_id) DO UPDATE SET unread = unread + 1`
      )
      .bind(p.to, p.from),
    db
      .prepare(
        `DELETE FROM direct_messages
         WHERE ${THREAD_WHERE} AND id <=
           (SELECT id FROM direct_messages WHERE ${THREAD_WHERE} ORDER BY id DESC LIMIT 1 OFFSET ?3)`
      )
      .bind(p.from, p.to, DM_KEEP),
    db
      .prepare(
        `UPDATE dm_reads SET unread = (
           SELECT COUNT(*) FROM direct_messages m
           WHERE m.sender_id = dm_reads.peer_id AND m.recipient_id = dm_reads.user_id AND m.id > dm_reads.last_read_id)
         WHERE changes() > 0 AND ((user_id = ?1 AND peer_id = ?2) OR (user_id = ?2 AND peer_id = ?1))`
      )
      .bind(p.from, p.to),
  ])
  const row = rowsOf<MsgRow>(res[0]!)[0]
  return row ? toMessage(row) : null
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

interface ConvRow extends MsgRow {
  recipient_id: number
  peer: number
  username: string
  display_name: string
  avatar_color: string
  avatar_updated_at: number | null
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
       SELECT c.peer, m.id, m.sender_id, m.text, m.created_at, u.username, u.display_name, u.avatar_color, u.avatar_updated_at,
              u.created_at AS user_created_at,
              COALESCE((SELECT r.unread FROM dm_reads r WHERE r.user_id = ?1 AND r.peer_id = c.peer), 0) AS unread
       FROM c INNER JOIN direct_messages m ON m.id = c.last_id INNER JOIN users u ON u.id = c.peer
       ORDER BY c.last_id DESC`
    )
    .bind(me)
    .all<ConvRow>()
  return rowsOf<ConvRow>(res).map((r) => ({
    peer: toUserPublic({ id: r.peer, username: r.username, display_name: r.display_name, avatar_color: r.avatar_color, avatar_updated_at: r.avatar_updated_at, created_at: r.user_created_at }),
    last: toMessage(r),
    unread: r.unread,
  }))
}
