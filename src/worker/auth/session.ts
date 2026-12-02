import type { MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { AppContext, AppEnv } from '../env'
import { now } from '../clock'
import { findSession, insertSession, SESSION_TTL_MS } from '../db/sessions'
import { avatarUrl } from '../db/users'
import { TOUCH_GAP_MS } from '../db/presence'
import { fail } from '../http/errors'
import { isHttps } from '../http/middleware'
import { hmacBase64Url, newToken, safeEqual, sha256Hex } from './crypto'

const COOKIE = 'cz_session'

// Over HTTPS the cookie gets the `__Host-` prefix (Secure, Path=/, no Domain). Plain
// http://localhost keeps the unprefixed name because browsers reject Secure cookies there.
// The cookie value is `<token>.<base64url HMAC-SHA256(SESSION_SECRET, token)>`; D1 still only
// stores SHA-256(token).
const MIN_SECRET_LENGTH = 16

export function hasSessionSecret(c: AppContext): boolean {
  const s = c.env.SESSION_SECRET
  return typeof s === 'string' && s.length >= MIN_SECRET_LENGTH
}

/** Throws a 500 `internal` (with a clear log line) when signing is not configured. */
export function requireSessionSecret(c: AppContext): void {
  if (hasSessionSecret(c)) return
  console.error('SESSION_SECRET is not configured (set it in .dev.vars or with `wrangler secret put SESSION_SECRET`, min 16 chars)')
  fail('internal')
}

async function readToken(c: AppContext): Promise<string | null> {
  const raw = isHttps(c.req.url) ? getCookie(c, COOKIE, 'host') : getCookie(c, COOKIE)
  if (!raw || !hasSessionSecret(c)) return null
  const dot = raw.lastIndexOf('.')
  if (dot <= 0) return null
  const token = raw.slice(0, dot)
  const mac = await hmacBase64Url(c.env.SESSION_SECRET, token)
  return safeEqual(mac, raw.slice(dot + 1)) ? token : null
}

export async function startSession(c: AppContext, userId: number): Promise<string> {
  requireSessionSecret(c)
  const token = newToken()
  const hash = await sha256Hex(token)
  await insertSession(c.env.DB, { tokenHash: hash, userId, now: now(), userAgent: c.req.header('user-agent')?.slice(0, 200) ?? null })
  const value = `${token}.${await hmacBase64Url(c.env.SESSION_SECRET, token)}`
  const base = { path: '/', httpOnly: true, sameSite: 'Lax' as const, maxAge: SESSION_TTL_MS / 1000 }
  if (isHttps(c.req.url)) setCookie(c, COOKIE, value, { ...base, secure: true, prefix: 'host' })
  else setCookie(c, COOKIE, value, base)
  c.set('sessionHash', hash)
  return hash
}

export function clearSessionCookie(c: AppContext): void {
  if (isHttps(c.req.url)) deleteCookie(c, COOKIE, { path: '/', secure: true, prefix: 'host' })
  else deleteCookie(c, COOKIE, { path: '/' })
}

/** Resolves the caller from the cookie (fixed 30-day expiry). Anonymous callers get user = null. */
export const loadAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set('user', null)
  c.set('sessionHash', null)
  const token = await readToken(c)
  const hadCookie = isHttps(c.req.url) ? getCookie(c, COOKIE, 'host') : getCookie(c, COOKIE)
  if (!token && hadCookie) clearSessionCookie(c) // unsigned, tampered or unverifiable: anonymous
  if (token) {
    const t = now()
    const hash = await sha256Hex(token)
    const row = await findSession(c.env.DB, hash, t, TOUCH_GAP_MS)
    if (row) {
      c.set('sessionHash', hash)
      c.set('user', {
        id: row.id, username: row.username, displayName: row.display_name,
        avatarColor: row.avatar_color, avatarUrl: avatarUrl(row.id, row.avatar_updated_at), bio: row.bio, createdAt: row.created_at,
      })
    } else {
      clearSessionCookie(c)
    }
  }
  await next()
}

export function requireUser(c: AppContext) {
  return c.get('user') ?? fail('unauthorized')
}
