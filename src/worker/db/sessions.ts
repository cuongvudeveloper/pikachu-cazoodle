import { rowsOf } from './util'

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
/** A session's expiry slides forward at most this often. */
export const SESSION_REFRESH_MS = 24 * 60 * 60 * 1000

/** The caller as the session middleware needs it (never the password hash). */
export interface SessionUser {
  id: number
  username: string
  display_name: string
  avatar_color: string
  avatar_updated_at: number | null
  bio: string
  created_at: number
}

export async function insertSession(
  db: D1Database,
  s: { tokenHash: string; userId: number; now: number; userAgent: string | null }
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_used_at, user_agent)
       VALUES (?1, ?2, ?3, ?4, ?3, ?5)`
    )
    .bind(s.tokenHash, s.userId, s.now, s.now + SESSION_TTL_MS, s.userAgent)
    .run()
}

/**
 * Resolves a session in ONE round trip: the user lookup and the guarded `users.last_seen_at` touch run in
 * the same batch. The touch only writes when the stored value is older than `touchGapMs`, so most polls
 * write nothing.
 */
export async function findSession(
  db: D1Database,
  tokenHash: string,
  now: number,
  touchGapMs: number
): Promise<SessionUser | null> {
  const [found] = await db.batch([
    db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar_color, u.avatar_updated_at, u.bio, u.created_at
         FROM sessions s INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?1 AND s.expires_at > ?2`
      )
      .bind(tokenHash, now),
    db
      .prepare(
        `UPDATE users SET last_seen_at = ?2
         WHERE id = (SELECT user_id FROM sessions WHERE token_hash = ?1 AND expires_at > ?2)
           AND (last_seen_at IS NULL OR last_seen_at < ?3)`
      )
      .bind(tokenHash, now, now - touchGapMs),
  ])
  return rowsOf<SessionUser>(found!)[0] ?? null
}

export async function slideSession(db: D1Database, tokenHash: string, now: number): Promise<void> {
  await db
    .prepare('UPDATE sessions SET expires_at = ?, last_used_at = ? WHERE token_hash = ?')
    .bind(now + SESSION_TTL_MS, now, tokenHash)
    .run()
}

export async function deleteSession(db: D1Database, tokenHash: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run()
}

export async function deleteOtherSessions(db: D1Database, userId: number, keepHash: string | null): Promise<void> {
  await db
    .prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?')
    .bind(userId, keepHash ?? '')
    .run()
}

export async function purgeExpiredSessions(db: D1Database, now: number): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run()
}
