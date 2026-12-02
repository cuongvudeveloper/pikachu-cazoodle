import { Hono } from 'hono'
import { z } from 'zod'
import type { MeResponse, OkResponse } from '../../shared/api'
import { hashPassword, verifyDummy, verifyPassword } from '../auth/crypto'
import {
  MAX_DISPLAY_NAME_LENGTH, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, cleanText, defaultAvatarColor, isValidUsername, usernameKey,
} from '../auth/rules'
import { clearSessionCookie, requireSessionSecret, startSession } from '../auth/session'
import { now } from '../clock'
import { deleteSession, purgeExpiredSessions } from '../db/sessions'
import { avatarUrl, findUserByKey, insertUser, type UserRow } from '../db/users'
import type { AppEnv, AuthUser } from '../env'
import { fail } from '../http/errors'
import { parseJson } from '../http/validation'
import { LIMITS, clear, enforce } from '../services/rateLimit'

export function toMe(u: UserRow | NonNullable<AuthUser>): MeResponse {
  const id = u.id
  const isRow = 'username_key' in u
  return {
    user: {
      id,
      username: u.username,
      displayName: isRow ? u.display_name : u.displayName,
      avatarColor: isRow ? u.avatar_color : u.avatarColor,
      avatarUrl: isRow ? avatarUrl(u.id, u.avatar_updated_at) : u.avatarUrl,
      createdAt: isRow ? u.created_at : u.createdAt,
      bio: u.bio,
    },
  }
}

const registerSchema = z.object({
  username: z.string().max(64),
  password: z.string().max(1024),
  displayName: z.string().max(200).optional(),
})
const loginSchema = z.object({ username: z.string().max(64), password: z.string().max(1024) })

export const authRoutes = new Hono<AppEnv>()

authRoutes.get('/me', (c) => {
  const u = c.get('user')
  return c.json<MeResponse>(u ? toMe(u) : { user: null })
})

authRoutes.post('/register', async (c) => {
  requireSessionSecret(c)
  const body = await parseJson(c, registerSchema)
  const username = body.username.trim()
  if (!isValidUsername(username)) fail('invalid_username')
  if (body.password.length < MIN_PASSWORD_LENGTH || body.password.length > MAX_PASSWORD_LENGTH) fail('invalid_password')
  const displayName = body.displayName === undefined || body.displayName.trim() === ''
    ? username
    : (cleanText(body.displayName, 1, MAX_DISPLAY_NAME_LENGTH) ?? fail('invalid_body'))
  const db = c.env.DB
  const id = await insertUser(db, {
    username, key: usernameKey(username), displayName, passwordHash: await hashPassword(body.password),
    avatarColor: defaultAvatarColor(username), now: now(),
  })
  if (id === null) fail('username_taken')
  await purgeExpiredSessions(db, now())
  await startSession(c, id)
  const user = await findUserByKey(db, usernameKey(username))
  return c.json<MeResponse>(toMe(user!))
})

authRoutes.post('/login', async (c) => {
  requireSessionSecret(c)
  const body = await parseJson(c, loginSchema)
  const key = usernameKey(body.username.trim())
  const db = c.env.DB
  const limitKey = `login:${c.get('ip')}:${key}`
  await enforce(db, limitKey, LIMITS.loginUser)
  const user = await findUserByKey(db, key)
  if (!user) {
    await verifyDummy(body.password)
    return fail('invalid_credentials')
  }
  if (!(await verifyPassword(body.password, user.password_hash))) fail('invalid_credentials')
  await clear(db, limitKey)
  await purgeExpiredSessions(db, now())
  await startSession(c, user.id)
  return c.json<MeResponse>(toMe(user))
})

authRoutes.post('/logout', async (c) => {
  const hash = c.get('sessionHash')
  if (hash) await deleteSession(c.env.DB, hash)
  clearSessionCookie(c)
  return c.json<OkResponse>({ ok: true })
})
