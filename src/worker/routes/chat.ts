import { Hono } from 'hono'
import { z } from 'zod'
import type { ChatBody, ChatListResponse, ChatPostResponse } from '../../shared/api'
import { requireUser } from '../auth/session'
import { now } from '../clock'
import { insertMessage, listMessages, wipeMessages } from '../db/chat'
import type { RoomRecord } from '../db/rooms'
import type { AppContext, AppEnv } from '../env'
import { cleanChatText } from '../http/chatText'
import { fail } from '../http/errors'
import { parseJson, requireId } from '../http/validation'
import { refreshRoom } from '../services/lifecycle'
import { findMember } from '../services/roomState'

const CHAT_PACE_MS = 1500
const bodySchema = z.object({ text: z.string().max(2000) })

export const chatRoutes = new Hono<AppEnv>()

/** Members only; a finished room's chat is wiped and locked. */
async function openChat(c: AppContext, userId: number): Promise<RoomRecord> {
  const roomId = requireId(c.req.param('id'))
  const rec = (await refreshRoom(c.env.DB, roomId)) ?? fail('not_found')
  if (!findMember(rec, userId)) fail('not_member')
  if (rec.room.status === 'finished') {
    await wipeMessages(c.env.DB, roomId)
    fail('room_finished')
  }
  return rec
}

chatRoutes.get('/rooms/:id/chat', async (c) => {
  const user = requireUser(c)
  const rec = await openChat(c, user.id)
  const after = Number(c.req.query('after') ?? 0)
  const since = Number.isSafeInteger(after) && after > 0 ? after : 0
  // The room read already carries the newest message id: an idle poll needs no chat query at all
  // (ids are AUTOINCREMENT, so nothing newer than `since` can exist when the newest id is not above it).
  if (since > 0 && rec.chatLastId <= since) return c.json<ChatListResponse>({ messages: [] })
  const messages = await listMessages(c.env.DB, rec.room.id, since)
  return c.json<ChatListResponse>({ messages })
})

chatRoutes.post('/rooms/:id/chat', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, bodySchema)) as ChatBody
  const text = cleanChatText(body.text)
  const rec = await openChat(c, user.id)
  const author = { id: user.id, username: user.username, displayName: user.displayName, avatarColor: user.avatarColor, avatarUrl: user.avatarUrl, createdAt: user.createdAt }
  const message = await insertMessage(c.env.DB, { roomId: rec.room.id, author, text, now: now(), paceMs: CHAT_PACE_MS })
  if (message === null) return fail('rate_limited')
  return c.json<ChatPostResponse>({ message })
})
