import { Hono } from 'hono'
import { z } from 'zod'
import type { MeResponse, OkResponse } from '../../shared/api'
import { hashPassword, verifyPassword } from '../auth/crypto'
import {
  AVATAR_COLOR_RE, MAX_DISPLAY_NAME_LENGTH, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, cleanBio, cleanText,
} from '../auth/rules'
import { clearSessionCookie, requireUser } from '../auth/session'
import { deleteOtherSessions } from '../db/sessions'
import { cleanupRooms, findUserOpenRooms } from '../db/rooms'
import { deleteUserRow, findUserById, updatePasswordHash, updateProfile } from '../db/users'
import type { AppEnv } from '../env'
import { fail } from '../http/errors'
import { parseJson } from '../http/validation'
import { refreshRoom } from '../services/lifecycle'
import { toMe } from './auth'

const profileSchema = z.object({
  displayName: z.string().max(200).optional(),
  bio: z.string().max(2000).optional(),
  avatarColor: z.string().max(16).optional(),
})
const passwordSchema = z.object({ currentPassword: z.string().max(1024), newPassword: z.string().max(1024) })
const deleteSchema = z.object({ password: z.string().max(1024) })

export const accountRoutes = new Hono<AppEnv>()

accountRoutes.patch('/profile', async (c) => {
  const user = requireUser(c)
  const body = await parseJson(c, profileSchema)
  const patch: { displayName?: string; bio?: string; avatarColor?: string } = {}
  if (body.displayName !== undefined) patch.displayName = cleanText(body.displayName, 1, MAX_DISPLAY_NAME_LENGTH) ?? fail('invalid_body')
  if (body.bio !== undefined) patch.bio = cleanBio(body.bio) ?? fail('invalid_body')
  if (body.avatarColor !== undefined) {
    if (!AVATAR_COLOR_RE.test(body.avatarColor)) fail('invalid_body')
    patch.avatarColor = body.avatarColor.toLowerCase()
  }
  await updateProfile(c.env.DB, user.id, patch)
  return c.json<MeResponse>(toMe((await findUserById(c.env.DB, user.id))!))
})

accountRoutes.post('/password', async (c) => {
  const user = requireUser(c)
  const body = await parseJson(c, passwordSchema)
  const row = (await findUserById(c.env.DB, user.id)) ?? fail('unauthorized')
  if (!(await verifyPassword(body.currentPassword, row.password_hash))) fail('wrong_password')
  if (body.newPassword.length < MIN_PASSWORD_LENGTH || body.newPassword.length > MAX_PASSWORD_LENGTH) fail('invalid_password')
  await updatePasswordHash(c.env.DB, user.id, await hashPassword(body.newPassword))
  await deleteOtherSessions(c.env.DB, user.id, c.get('sessionHash'))
  return c.json<OkResponse>({ ok: true })
})

accountRoutes.post('/delete', async (c) => {
  const user = requireUser(c)
  const body = await parseJson(c, deleteSchema)
  const row = (await findUserById(c.env.DB, user.id)) ?? fail('unauthorized')
  if (!(await verifyPassword(body.password, row.password_hash))) fail('wrong_password')
  const open = await findUserOpenRooms(c.env.DB, user.id)
  await deleteUserRow(c.env.DB, user.id)
  clearSessionCookie(c)
  // Live rooms re-evaluate without the user (a match with no contestant left finishes).
  await cleanupRooms(c.env.DB)
  for (const r of open) await refreshRoom(c.env.DB, r.room_id)
  return c.json<OkResponse>({ ok: true })
})
