import { Hono } from 'hono'
import { z } from 'zod'
import type { AnnouncementsResponse, OkResponse } from '../../shared/api'
import { requireUser } from '../auth/session'
import { listAnnouncements, markAnnouncementsSeen } from '../db/announcements'
import type { AppEnv } from '../env'
import { parseJson } from '../http/validation'

const seenSchema = z.object({ upTo: z.number().int().nonnegative() })

/** Site-wide announcements. Rows are inserted directly in D1 (see migrations/0009_announcements.sql). */
export const announcementRoutes = new Hono<AppEnv>()

announcementRoutes.get('/announcements', async (c) => {
  const user = c.get('user')
  return c.json<AnnouncementsResponse>(await listAnnouncements(c.env.DB, user?.id ?? null))
})

announcementRoutes.post('/announcements/seen', async (c) => {
  const user = requireUser(c)
  const { upTo } = await parseJson(c, seenSchema)
  await markAnnouncementsSeen(c.env.DB, user.id, upTo)
  return c.json<OkResponse>({ ok: true })
})
