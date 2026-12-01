import type { UserRow } from './users'

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
/** A session's expiry slides forward at most this often. */
export const SESSION_REFRESH_MS = 24 * 60 * 60 * 1000

export interface SessionWithUser extends UserRow {
  session_expires_at: number
  session_last_used_at: number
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

export function findSession(db: D1Database, tokenHash: string, now: number): Promise<SessionWithUser | null> {
  return db
    .prepare(
      `SELECT u.*, s.expires_at AS session_expires_at, s.last_used_at AS session_last_used_at
       FROM sessions s INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .bind(tokenHash, now)
    .first<SessionWithUser>()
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
