import { Hono } from 'hono'
import { z } from 'zod'
import type { ChatBody, ChatListResponse, ChatPostResponse } from '../../shared/api'
import { requireUser } from '../auth/session'
import { isGiphyUrl } from '../../shared/giphy'
import { now } from '../clock'
import { getMessage, insertMessage, listMessages, pruneMessages, wipeMessages } from '../db/chat'
import type { AppContext, AppEnv } from '../env'
import { fail } from '../http/errors'
import { parseJson, requireId } from '../http/validation'
import { refreshRoom } from '../services/lifecycle'
import { findMember } from '../services/roomState'

const CHAT_MAX_LEN = 300
const CHAT_PACE_MS = 1500
const bodySchema = z.object({ text: z.string().max(2000) })

export const chatRoutes = new Hono<AppEnv>()

/** Members only; a finished room's chat is wiped and locked. */
async function openChat(c: AppContext, userId: number): Promise<number> {
  const roomId = requireId(c.req.param('id'))
  const rec = (await refreshRoom(c.env.DB, roomId)) ?? fail('not_found')
  if (!findMember(rec, userId)) fail('not_member')
  if (rec.room.status === 'finished') {
    await wipeMessages(c.env.DB, roomId)
    fail('room_finished')
  }
  return roomId
}

chatRoutes.get('/rooms/:id/chat', async (c) => {
  const user = requireUser(c)
  const roomId = await openChat(c, user.id)
  const after = Number(c.req.query('after') ?? 0)
  const messages = await listMessages(c.env.DB, roomId, Number.isSafeInteger(after) && after > 0 ? after : 0)
  return c.json<ChatListResponse>({ messages })
})

chatRoutes.post('/rooms/:id/chat', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, bodySchema)) as ChatBody
  const text = body.text.trim()
  if (text.startsWith('gif:') && !isGiphyUrl(text.slice(4))) fail('invalid_body')
  // eslint-disable-next-line no-control-regex
  if (text.length === 0 || text.length > CHAT_MAX_LEN || /[\u0000-\u001f\u007f]/.test(text)) fail('invalid_body')
  const roomId = await openChat(c, user.id)
  const id = await insertMessage(c.env.DB, { roomId, userId: user.id, text, now: now(), paceMs: CHAT_PACE_MS })
  if (id === null) return fail('rate_limited')
  await pruneMessages(c.env.DB, roomId) // an index seek, cheap enough for every insert
  return c.json<ChatPostResponse>({ message: (await getMessage(c.env.DB, id))! })
})
