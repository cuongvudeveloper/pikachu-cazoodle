import type { UserPublic } from '../../shared/api'
import { changesOf, rowsOf } from './util'

export interface UserRow {
  id: number
  username: string
  username_key: string
  display_name: string
  password_hash: string
  avatar_color: string
  /** Upload time of the profile picture; NULL when the user has none (migration 0004). */
  avatar_updated_at: number | null
  bio: string
  created_at: number
  last_seen_at: number | null
}

/** Versioned picture URL (the version changes on every upload, so responses can be cached forever). */
export function avatarUrl(id: number, updatedAt: number | null): string | null {
  return updatedAt === null ? null : `/api/avatars/${id}?v=${updatedAt}`
}

export function toUserPublic(row: {
  id: number
  username: string
  display_name: string
  avatar_color: string
  avatar_updated_at: number | null
  created_at: number
}): UserPublic {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarColor: row.avatar_color,
    avatarUrl: avatarUrl(row.id, row.avatar_updated_at),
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

/** Stores (or replaces) the user's picture and bumps the URL version in one batch. */
export async function setAvatar(db: D1Database, id: number, mime: string, data: Uint8Array, now: number): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO user_avatars (user_id, mime, data, updated_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (user_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at`
      )
      // D1 documents ArrayBuffer for BLOB binds; copy out exactly the view's bytes.
      .bind(id, mime, data.slice().buffer, now),
    db.prepare('UPDATE users SET avatar_updated_at = ? WHERE id = ?').bind(now, id),
  ])
}

export async function deleteAvatar(db: D1Database, id: number): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM user_avatars WHERE user_id = ?').bind(id),
    db.prepare('UPDATE users SET avatar_updated_at = NULL WHERE id = ?').bind(id),
  ])
}

export async function loadAvatar(db: D1Database, id: number): Promise<{ mime: string; data: ArrayBuffer } | null> {
  const row = await db
    .prepare('SELECT mime, data FROM user_avatars WHERE user_id = ?')
    .bind(id)
    .first<{ mime: string; data: ArrayBuffer | number[] }>()
  if (!row) return null
  // D1 returns BLOBs as an array of byte values (or an ArrayBuffer, depending on the runtime).
  const data = Array.isArray(row.data) ? new Uint8Array(row.data).buffer : row.data
  return { mime: row.mime, data }
}

export async function updatePasswordHash(db: D1Database, id: number, hash: string): Promise<void> {
  await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(hash, id).run()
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

export async function findUsersByIds(db: D1Database, ids: number[]): Promise<UserRow[]> {
  if (ids.length === 0) return []
  const res = await db
    .prepare(`SELECT * FROM users WHERE id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .all<UserRow>()
  return rowsOf<UserRow>(res)
}
