import { Hono } from 'hono'
import { z } from 'zod'
import type {
  ChoiceBody, CreateRoomBody, ReadyBody, CurrentRoomResponse, JoinBody, KickBody, OkResponse, QuickPlayBody, RoleBody,
  RoomListResponse, RoomResponse, SettingsBody,
} from '../../shared/api'
import { isGameId } from '../../shared/games'
import { requireUser } from '../auth/session'
import { now } from '../clock'
import { findUserOpenRooms, getRoomListRow, listRooms, type RoomRecord } from '../db/rooms'
import type { AppContext, AppEnv } from '../env'
import { fail } from '../http/errors'
import { parseJson, parseJsonValue, requireId } from '../http/validation'
import { LIMITS, enforce } from '../services/rateLimit'
import { forfeitMatch, enterMatch, performAction, submitProgress, syncRoom } from '../services/play'
import { refreshRoom } from '../services/lifecycle'
import { quickPlay } from '../services/matchmaking'
import {
  createRoom, findLockedRoomId, joinRoom, kickMember, leaveRoom, setChoice, setReady, setRole, startRoom, updateSettings,
} from '../services/roomActions'
import { toRoomView, toSummary } from '../services/roomView'
import { sweepRooms } from '../services/sweep'

const gameIdSchema = z.string().refine(isGameId)
const createSchema = z.object({
  gameId: gameIdSchema,
  name: z.string().max(200),
  password: z.string().max(200).optional(),
  durationMinutes: z.number(),
  settings: z.record(z.unknown()).optional(),
})
const quickSchema = z.object({ gameId: gameIdSchema })
const joinSchema = z.object({ password: z.string().max(200).optional(), asSpectator: z.boolean().optional() })
const roleSchema = z.object({ role: z.enum(['player', 'spectator']) })
const readySchema = z.object({ ready: z.boolean() })
const choiceSchema = z.object({ choice: z.string().max(64).nullable() })
const settingsSchema = z.object({
  settings: z.record(z.unknown()).optional(),
  durationMinutes: z.number().optional(),
  name: z.string().max(200).optional(),
})
const kickSchema = z.object({ userId: z.number().int().positive() })

export async function roomResponse(c: AppContext, rec: RoomRecord): Promise<Response> {
  const viewer = c.get('user')?.id ?? null
  const t = now()
  // The match id and newest chat id were read together with the room (no extra queries here).
  const view = toRoomView(rec, viewer, rec.matchId, t)
  // Chat is members-only, so only they learn the newest message id (the web client derives its unread badge from it).
  const chatLastId = view.me && rec.room.status !== 'finished' ? rec.chatLastId : 0
  return c.json<RoomResponse>({ room: view, serverNow: t, chatLastId })
}

export const roomRoutes = new Hono<AppEnv>()

roomRoutes.get('/rooms', async (c) => {
  const status = c.req.query('status')
  const game = c.req.query('game')
  if (game !== undefined && !isGameId(game)) fail('bad_request')
  if (status !== undefined && !['open', 'waiting', 'playing', 'finished'].includes(status)) fail('bad_request')
  await sweepRooms(c.env.DB)
  const rows = await listRooms(c.env.DB, {
    gameId: game as never,
    status: status === undefined ? undefined : status === 'open' ? 'waiting' : (status as 'waiting' | 'playing' | 'finished'),
    now: now(),
  })
  const t = now()
  return c.json<RoomListResponse>({ rooms: rows.map((r) => toSummary(r, t)) })
})

roomRoutes.post('/rooms', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, createSchema)) as CreateRoomBody
  return roomResponse(c, await createRoom(c.env.DB, user.id, body))
})

roomRoutes.post('/matchmaking/quick', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, quickSchema)) as QuickPlayBody
  return roomResponse(c, await quickPlay(c.env.DB, user.id, body.gameId))
})

roomRoutes.get('/me/room', async (c) => {
  const user = requireUser(c)
  const db = c.env.DB
  const open = await findUserOpenRooms(db, user.id) // read once, shared by both lookups below
  const lockedId = await findLockedRoomId(db, user.id, now(), open)
  let roomId = lockedId
  if (roomId === null) {
    for (const r of open) {
      // An eliminated contestant of a running match has left it: only the standings row remains.
      if (r.status === 'playing' && r.role === 'player' && r.state === 'eliminated') continue
      const rec = await refreshRoom(db, r.room_id)
      if (rec && rec.room.status !== 'finished') {
        roomId = r.room_id
        break
      }
    }
  }
  const row = roomId === null ? null : await getRoomListRow(db, roomId)
  return c.json<CurrentRoomResponse>({ room: row ? toSummary(row, now()) : null, locked: lockedId !== null })
})

roomRoutes.get('/rooms/:id', async (c) => {
  const rec = (await refreshRoom(c.env.DB, requireId(c.req.param('id')))) ?? fail('not_found')
  return roomResponse(c, rec)
})

roomRoutes.post('/rooms/:id/sync', async (c) => {
  const user = requireUser(c)
  return roomResponse(c, await syncRoom(c.env.DB, user.id, requireId(c.req.param('id'))))
})

roomRoutes.post('/rooms/:id/join', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, joinSchema)) as JoinBody
  return roomResponse(c, await joinRoom(c.env.DB, user.id, requireId(c.req.param('id')), body))
})

roomRoutes.post('/rooms/:id/leave', async (c) => {
  const user = requireUser(c)
  await leaveRoom(c.env.DB, user.id, requireId(c.req.param('id')))
  return c.json<OkResponse>({ ok: true })
})

roomRoutes.post('/rooms/:id/role', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, roleSchema)) as RoleBody
  return roomResponse(c, await setRole(c.env.DB, user.id, requireId(c.req.param('id')), body.role))
})

roomRoutes.post('/rooms/:id/choice', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, choiceSchema)) as ChoiceBody
  return roomResponse(c, await setChoice(c.env.DB, user.id, requireId(c.req.param('id')), body.choice))
})

roomRoutes.post('/rooms/:id/ready', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, readySchema)) as ReadyBody
  return roomResponse(c, await setReady(c.env.DB, user.id, requireId(c.req.param('id')), body.ready))
})

roomRoutes.patch('/rooms/:id/settings', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, settingsSchema)) as SettingsBody
  return roomResponse(c, await updateSettings(c.env.DB, user.id, requireId(c.req.param('id')), body))
})

roomRoutes.post('/rooms/:id/kick', async (c) => {
  const user = requireUser(c)
  const body = (await parseJson(c, kickSchema)) as KickBody
  return roomResponse(c, await kickMember(c.env.DB, user.id, requireId(c.req.param('id')), body.userId))
})

roomRoutes.post('/rooms/:id/start', async (c) => {
  const user = requireUser(c)
  return roomResponse(c, await startRoom(c.env.DB, user.id, requireId(c.req.param('id'))))
})

roomRoutes.post('/rooms/:id/action', async (c) => {
  const user = requireUser(c)
  // The rate limit runs alongside the body parse and the room read (see performAction); a
  // rate-limited request still fails with rate_limited first, as before.
  const gate = enforce(c.env.DB, `action:${user.id}`, LIMITS.action)
  gate.catch(() => undefined) // awaited below; this only stops an early throw from leaving it unhandled
  const body = await parseJsonValue(c).catch(async (err: unknown) => {
    await gate
    throw err
  })
  return roomResponse(c, await performAction(c.env.DB, user.id, requireId(c.req.param('id')), body, gate))
})

roomRoutes.post('/rooms/:id/enter', async (c) => {
  const user = requireUser(c)
  return c.json(await enterMatch(c.env.DB, user.id, requireId(c.req.param('id'))))
})

roomRoutes.post('/rooms/:id/progress', async (c) => {
  const user = requireUser(c)
  const body = await parseJsonValue(c)
  return roomResponse(c, await submitProgress(c.env.DB, user.id, requireId(c.req.param('id')), body))
})

// Also sent as a beacon on page exit (text/plain body, possibly empty): the body is ignored.
roomRoutes.post('/rooms/:id/forfeit', async (c) => {
  const user = requireUser(c)
  await forfeitMatch(c.env.DB, user.id, requireId(c.req.param('id')))
  return c.json<OkResponse>({ ok: true })
})

