import { Hono } from 'hono'
import { z } from 'zod'
import type { DmBody, DmListResponse, DmPostResponse, DmThreadResponse, OkResponse, PresenceResponse } from '../../shared/api'
import { requireUser } from '../auth/session'
import { now } from '../clock'
import { insertDm, listConversations, loadThread, markRead } from '../db/directMessages'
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
  const { users, unreadDm } = await listOnline(c.env.DB, t, user.id)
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
  const peerId = requireId(c.req.param('userId'))
  if (peerId === user.id) fail('bad_request')
  const after = Number(c.req.query('after') ?? 0)
  // Peer lookup and messages in one round trip.
  const { peer, messages } = await loadThread(c.env.DB, user.id, peerId, Number.isSafeInteger(after) && after > 0 ? after : 0)
  if (!peer) fail('not_found')
  return c.json<DmThreadResponse>({ peer: toUserPublic(peer), messages })
})

dmRoutes.post('/dm/:userId', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, bodySchema)) as DmBody
  const text = cleanChatText(body.text)
  const peerId = requireId(c.req.param('userId'))
  if (peerId === user.id) fail('bad_request')
  const message = await insertDm(c.env.DB, { from: user.id, to: peerId, text, now: now(), paceMs: DM_PACE_MS })
  if (!message) {
    // Nothing inserted: an unknown recipient is a 404, otherwise the sender was paced out.
    if (!(await findUserById(c.env.DB, peerId))) fail('not_found')
    return fail('rate_limited')
  }
  return c.json<DmPostResponse>({ message })
})

dmRoutes.post('/dm/:userId/read', async (c) => {
  const user = requireUser(c)
  const body = await parseJson(c, readSchema)
  const peer = await loadPeer(c, user.id)
  await markRead(c.env.DB, user.id, peer.id, body.upTo)
  return c.json<OkResponse>({ ok: true })
})
