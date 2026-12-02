import { Hono } from 'hono'
import { z } from 'zod'
import type { DmBody, DmListResponse, DmPostResponse, DmThreadResponse, OkResponse, PresenceResponse } from '../../shared/api'
import { requireUser } from '../auth/session'
import { now } from '../clock'
import { countUnread, insertDm, listConversations, listThread, markRead, pruneThread } from '../db/directMessages'
import { listOnline } from '../db/presence'
import { findUserById, toUserPublic } from '../db/users'
import type { AppContext, AppEnv } from '../env'
import { cleanChatText } from '../http/chatText'
import { fail } from '../http/errors'
import { parseJson, requireId } from '../http/validation'

const DM_PACE_MS = 1000
const readSchema = z.object({ upTo: z.number().int().nonnegative().optional() })
const bodySchema = z.object({ text: z.string().max(2000) })

export const dmRoutes = new Hono<AppEnv>()

/** Presence poll: who is online right now plus the caller's unread DM total (the caller's own request also refreshes last_seen_at). */
dmRoutes.get('/presence', async (c) => {
  const user = requireUser(c)
  const t = now()
  const [users, unreadDm] = await Promise.all([listOnline(c.env.DB, t), countUnread(c.env.DB, user.id)])
  return c.json<PresenceResponse>({ users, unreadDm, serverNow: t })
})

dmRoutes.get('/dm', async (c) => {
  const user = requireUser(c)
  return c.json<DmListResponse>({ conversations: await listConversations(c.env.DB, user.id) })
})

/** The other user of `/dm/:userId`; must exist and not be the caller. */
async function loadPeer(c: AppContext, me: number) {
  const peerId = requireId(c.req.param('userId'))
  if (peerId === me) fail('bad_request')
  return (await findUserById(c.env.DB, peerId)) ?? fail('not_found')
}

dmRoutes.get('/dm/:userId', async (c) => {
  const user = requireUser(c)
  const peer = await loadPeer(c, user.id)
  const after = Number(c.req.query('after') ?? 0)
  const messages = await listThread(c.env.DB, user.id, peer.id, Number.isSafeInteger(after) && after > 0 ? after : 0)
  return c.json<DmThreadResponse>({ peer: toUserPublic(peer), messages })
})

dmRoutes.post('/dm/:userId', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, bodySchema)) as DmBody
  const text = cleanChatText(body.text)
  const peer = await loadPeer(c, user.id)
  const message = await insertDm(c.env.DB, { from: user.id, to: peer.id, text, now: now(), paceMs: DM_PACE_MS })
  if (!message) return fail('rate_limited')
  await pruneThread(c.env.DB, user.id, peer.id)
  return c.json<DmPostResponse>({ message })
})

dmRoutes.post('/dm/:userId/read', async (c) => {
  const user = requireUser(c)
  const body = await parseJson(c, readSchema)
  const peer = await loadPeer(c, user.id)
  await markRead(c.env.DB, user.id, peer.id, body.upTo)
  return c.json<OkResponse>({ ok: true })
})
