import { Hono } from 'hono'
import { z } from 'zod'
import { VOICE_SDP_MAX, VOICE_SIGNALS_PER_SYNC, type OkResponse, type VoiceIceResponse, type VoiceSyncResponse } from '../../shared/api'
import { requireUser } from '../auth/session'
import { now } from '../clock'
import { leaveVoice, syncVoice, voiceAccess, voiceRefusal } from '../db/voice'
import type { AppEnv } from '../env'
import { fail } from '../http/errors'
import { parseJson, requireId } from '../http/validation'
import { LIMITS, enforce } from '../services/rateLimit'
import { voiceIceServers } from '../services/turn'
import { voiceQuotaExceeded } from '../services/turnQuota'

const idSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const bodySchema = z.object({
  micOn: z.boolean(),
  fresh: z.boolean().optional(),
  after: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  signals: z
    .array(z.object({ to: idSchema, kind: z.enum(['offer', 'answer']), sdp: z.string().min(1).max(VOICE_SDP_MAX), ref: z.string().max(256) }))
    .max(VOICE_SIGNALS_PER_SYNC),
})

export const voiceRoutes = new Hono<AppEnv>()

/** Join (first call) or heartbeat; relays SDP offers/answers between members of an unfinished room. */
voiceRoutes.post('/rooms/:id/voice/sync', async (c) => {
  const user = requireUser(c)
  const roomId = requireId(c.req.param('id'))
  const body = await parseJson(c, bodySchema)
  // Over the monthly TURN cap: drop the caller from voice so open sessions close too.
  if (await voiceQuotaExceeded(c.env, now())) {
    await leaveVoice(c.env.DB, roomId, user.id)
    fail('voice_quota_exceeded')
  }
  const signals = body.signals.filter((s) => s.to !== user.id)
  const res = await syncVoice(c.env.DB, { roomId, userId: user.id, micOn: body.micOn, fresh: body.fresh === true, after: body.after, signals, now: now() })
  if (res === null) {
    await leaveVoice(c.env.DB, roomId, user.id)
    return fail(await voiceRefusal(c.env.DB, roomId, user.id))
  }
  return c.json<VoiceSyncResponse>(res)
})

/** STUN/TURN servers for a voice session; TURN credentials are short-lived and per call. */
voiceRoutes.get('/rooms/:id/voice/ice', async (c) => {
  const user = requireUser(c)
  const roomId = requireId(c.req.param('id'))
  const refused = await voiceAccess(c.env.DB, roomId, user.id)
  if (refused) fail(refused)
  if (await voiceQuotaExceeded(c.env, now())) fail('voice_quota_exceeded')
  await enforce(c.env.DB, `voice-ice:${user.id}`, LIMITS.voiceIce)
  c.header('Cache-Control', 'no-store')
  return c.json<VoiceIceResponse>(await voiceIceServers(c.env))
})

/** Idempotent: only removes the caller's own voice rows, so it needs no membership check. */
voiceRoutes.post('/rooms/:id/voice/leave', async (c) => {
  const user = requireUser(c)
  await leaveVoice(c.env.DB, requireId(c.req.param('id')), user.id)
  return c.json<OkResponse>({ ok: true })
})
