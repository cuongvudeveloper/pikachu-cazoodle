import type { UserPublic } from '../../shared/api'
import { changesOf, rowsOf } from './util'

export interface UserRow {
  id: number
  username: string
  username_key: string
  display_name: string
  password_hash: string
  avatar_color: string
  bio: string
  created_at: number
  last_seen_at: number | null
}

export function toUserPublic(row: {
  id: number
  username: string
  display_name: string
  avatar_color: string
  created_at: number
}): UserPublic {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarColor: row.avatar_color,
    createdAt: row.created_at,
  }
}

export function findUserByKey(db: D1Database, key: string): Promise<UserRow | null> {
  return db.prepare('SELECT * FROM users WHERE username_key = ?').bind(key).first<UserRow>()
}

export function findUserById(db: D1Database, id: number): Promise<UserRow | null> {
  return db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>()
}

/** One atomic statement: both uniqueness keys are checked and the row inserted together. */
export async function insertUser(
  db: D1Database,
  u: { username: string; key: string; displayName: string; passwordHash: string; avatarColor: string; now: number }
): Promise<number | null> {
  try {
    const row = await db
      .prepare(
        `INSERT INTO users (username, username_key, display_name, password_hash, avatar_color, bio, created_at, last_seen_at)
         SELECT ?1, ?2, ?3, ?4, ?5, '', ?6, ?6
         WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = ?1 OR username_key = ?2)
         RETURNING id`
      )
      .bind(u.username, u.key, u.displayName, u.passwordHash, u.avatarColor, u.now)
      .first<{ id: number }>()
    return row?.id ?? null
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message)) return null
    throw err
  }
}

export async function updateProfile(
  db: D1Database,
  id: number,
  patch: { displayName?: string; bio?: string; avatarColor?: string }
): Promise<void> {
  await db
    .prepare(
      `UPDATE users SET display_name = COALESCE(?, display_name), bio = COALESCE(?, bio),
              avatar_color = COALESCE(?, avatar_color) WHERE id = ?`
    )
    .bind(patch.displayName ?? null, patch.bio ?? null, patch.avatarColor ?? null, id)
    .run()
}

export async function updatePasswordHash(db: D1Database, id: number, hash: string): Promise<void> {
  await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(hash, id).run()
}

export async function touchLastSeen(db: D1Database, id: number, now: number, minGapMs: number): Promise<void> {
  await db
    .prepare('UPDATE users SET last_seen_at = ?1 WHERE id = ?2 AND (last_seen_at IS NULL OR last_seen_at < ?3)')
    .bind(now, id, now - minGapMs)
    .run()
}

/**
 * Deletes the account. Foreign keys cascade sessions, memberships, chat, stats and match
 * participations; matches that only this user played in are removed in the same batch.
 */
export async function deleteUserRow(db: D1Database, id: number): Promise<boolean> {
  const res = await db.batch([
    // Matches only this user played in go first (their participation rows would vanish anyway).
    db
      .prepare(
        `DELETE FROM matches
         WHERE id IN (SELECT match_id FROM match_participants WHERE user_id = ?1)
           AND NOT EXISTS (SELECT 1 FROM match_participants p WHERE p.match_id = matches.id AND p.user_id != ?1)`
      )
      .bind(id),
    db.prepare('DELETE FROM users WHERE id = ?').bind(id),
  ])
  return changesOf(res[1]!) > 0
}

export async function countUsers(db: D1Database): Promise<number> {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>()
  return row?.n ?? 0
}

export async function findUsersByIds(db: D1Database, ids: number[]): Promise<UserRow[]> {
  if (ids.length === 0) return []
  const res = await db
    .prepare(`SELECT * FROM users WHERE id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .all<UserRow>()
  return rowsOf<UserRow>(res)
}
