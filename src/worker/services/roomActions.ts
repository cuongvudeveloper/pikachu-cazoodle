// Room lifecycle commands. Every command checks membership/role/owner, then writes with guards in SQL.
import type { CreateRoomBody, JoinBody, MemberRole, SettingsBody } from '../../shared/api'
import { getGameMeta } from '../../shared/games'
import { durationsFor, type GameMeta, type GameSettings } from '../../shared/games/types'
import {
  cleanupRooms, createRoomWithOwner, findUserOpenRooms, joinRoomMember, removeIdleWaitingMembers, removeMember,
  setMemberChoice, setMemberReady, setMemberRole, startRoomWrite, sweepScan, updateRoomConfig, type RoomRecord,
} from '../db/rooms'
import { hashPassword, secureRng, verifyPassword } from '../auth/crypto'
import { MAX_ROOM_NAME_LENGTH, MAX_ROOM_PASSWORD_LENGTH, MIN_ROOM_PASSWORD_LENGTH, cleanText } from '../auth/rules'
import { now as clock } from '../clock'
import { getServerGame } from '../games'
import { fail } from '../http/errors'
import { refreshRoom, reload } from './lifecycle'
import { MAX_ROOM_MEMBERS } from '../db/rooms'
import { findMember, isLockedMember, parseRoomSettings } from './roomState'

const WAITING_IDLE_MS = 5 * 60_000
let lastIdleSweep = 0

/** Removes waiting-room members without a heartbeat (lazy, throttled per isolate). */
export async function sweepIdleWaiting(db: D1Database, now = clock(), force = false): Promise<void> {
  if (!force && now - lastIdleSweep < 10_000 && now >= lastIdleSweep) return
  lastIdleSweep = now
  await cleanupRooms(db, await removeIdleWaitingMembers(db, now - WAITING_IDLE_MS))
}

/**
 * Sweep entry point: one batch removes idle waiting members and finds the rooms the sweep must refresh
 * (past their clock, or finished and unrecorded). Returns those room ids.
 */
export async function sweepIdleAndScan(db: D1Database, now: number, limit: number): Promise<number[]> {
  lastIdleSweep = now
  const { idleRoomIds, dueRoomIds } = await sweepScan(db, now, now - WAITING_IDLE_MS, limit)
  await cleanupRooms(db, idleRoomIds)
  return dueRoomIds
}

export function resetThrottles(): void {
  lastIdleSweep = 0
}

/** The requested duration when the game allows it (durationsFor), else the fallback. */
export function normalizeDuration(value: number | undefined, fallback: number, meta: Pick<GameMeta, 'unlimitedDuration'> = {}): number {
  return durationsFor(meta).includes(value as number) ? (value as number) : fallback
}

/** Id of a running room where the user is an active contestant (refreshed first), or null. */
export async function findLockedRoomId(
  db: D1Database,
  userId: number,
  now = clock(),
  openRooms?: Awaited<ReturnType<typeof findUserOpenRooms>>
): Promise<number | null> {
  for (const r of openRooms ?? (await findUserOpenRooms(db, userId))) {
    if (!isLockedMember(r.status, r)) continue
    const rec = await refreshRoom(db, r.room_id, now)
    const m = rec ? findMember(rec, userId) : undefined
    if (rec && isLockedMember(rec.room.status, m)) return r.room_id
  }
  return null
}

async function requireLoaded(db: D1Database, roomId: number): Promise<RoomRecord> {
  return (await refreshRoom(db, roomId)) ?? fail('not_found')
}

function passwordOrNull(raw: string | undefined): string | null {
  const p = (raw ?? '').trim()
  if (p === '') return null
  if (p.length < MIN_ROOM_PASSWORD_LENGTH || p.length > MAX_ROOM_PASSWORD_LENGTH) fail('invalid_password')
  return p
}

export async function createRoom(
  db: D1Database,
  userId: number,
  body: CreateRoomBody,
  opts: { quickplay?: boolean } = {}
): Promise<RoomRecord> {
  const meta = getGameMeta(body.gameId) ?? fail('not_found')
  const name = cleanText(body.name, 1, MAX_ROOM_NAME_LENGTH) ?? fail('invalid_body')
  const password = passwordOrNull(body.password)
  const settings = getServerGame(meta.id).parseSettings(body.settings)
  if (await findLockedRoomId(db, userId)) fail('locked_in_match')
  await sweepIdleWaiting(db)
  const { roomId, leftRoomIds } = await createRoomWithOwner(db, {
    gameId: meta.id,
    name,
    numberedName: opts.quickplay === true,
    passwordHash: password ? await hashPassword(password) : null,
    ownerId: userId,
    durationMinutes: normalizeDuration(body.durationMinutes, meta.defaultDurationMinutes, meta),
    settingsJson: JSON.stringify(settings),
    isQuickplay: opts.quickplay === true,
    now: clock(),
  })
  await cleanupRooms(db, leftRoomIds)
  return requireLoaded(db, roomId)
}

export async function joinRoom(db: D1Database, userId: number, roomId: number, body: JoinBody): Promise<RoomRecord> {
  const rec = await requireLoaded(db, roomId)
  const room = rec.room
  if (room.status === 'finished') fail('room_finished')
  if (findMember(rec, userId)) return rec
  const lockedId = await findLockedRoomId(db, userId)
  if (lockedId !== null) fail('locked_in_match')
  if (rec.members.length >= MAX_ROOM_MEMBERS) fail('room_full')
  if (room.password_hash && !(await verifyPassword((body.password ?? '').trim(), room.password_hash))) fail('room_password')

  const joined = await joinRoomMember(db, {
    roomId,
    userId,
    maxPlayers: getServerGame(room.game_id).meta.maxPlayers,
    asSpectator: body.asSpectator === true,
    now: clock(),
  })
  if (!joined) {
    const after = await requireLoaded(db, roomId)
    if (findMember(after, userId)) return after
    fail(after.room.status === 'finished' ? 'room_finished' : 'room_full')
  }
  await cleanupRooms(db, joined.leftRoomIds)
  return requireLoaded(db, roomId)
}

export async function leaveRoom(db: D1Database, userId: number, roomId: number): Promise<void> {
  const rec = await requireLoaded(db, roomId)
  const m = findMember(rec, userId)
  if (!m || rec.room.status === 'finished') return
  if (isLockedMember(rec.room.status, m)) fail('locked_in_match')
  // An eliminated contestant of a running match keeps the row (their score stays in the standings).
  if (rec.room.status === 'playing' && m.role === 'player') return
  await removeMember(db, roomId, userId)
  await cleanupRooms(db, [roomId])
}

function requireMember(rec: RoomRecord, userId: number) {
  return findMember(rec, userId) ?? fail('not_member')
}

function requireWaiting(rec: RoomRecord): void {
  if (rec.room.status !== 'waiting') fail(rec.room.status === 'finished' ? 'room_finished' : 'room_not_waiting')
}

function requireOwner(rec: RoomRecord, userId: number): void {
  requireMember(rec, userId)
  if (rec.room.owner_id !== userId) fail('not_owner')
}

export async function setRole(db: D1Database, userId: number, roomId: number, role: MemberRole): Promise<RoomRecord> {
  const rec = await requireLoaded(db, roomId)
  const m = requireMember(rec, userId)
  requireWaiting(rec)
  if (m.role !== role && !(await setMemberRole(db, { roomId, userId, role, maxPlayers: getServerGame(rec.room.game_id).meta.maxPlayers }))) {
    fail('room_full')
  }
  return requireLoaded(db, roomId)
}

export async function setReady(db: D1Database, userId: number, roomId: number, ready: boolean): Promise<RoomRecord> {
  const rec = await requireLoaded(db, roomId)
  const m = requireMember(rec, userId)
  requireWaiting(rec)
  if (m.role !== 'player') fail('not_player')
  if (!(await setMemberReady(db, { roomId, userId, ready }))) fail('conflict') // left the seat or started meanwhile
  return requireLoaded(db, roomId)
}

export async function setChoice(db: D1Database, userId: number, roomId: number, choice: string | null): Promise<RoomRecord> {
  const rec = await requireLoaded(db, roomId)
  const m = requireMember(rec, userId)
  requireWaiting(rec)
  const spec = getServerGame(rec.room.game_id).meta.memberChoice
  if (!spec) fail('not_supported')
  if (m.role !== 'player') fail('not_player')
  if (choice !== null && !spec.options.some((o) => o.id === choice)) fail('invalid_choice')
  if (!(await setMemberChoice(db, { roomId, userId, choice, unique: spec.unique }))) fail('choice_taken')
  return requireLoaded(db, roomId)
}

export async function updateSettings(db: D1Database, userId: number, roomId: number, body: SettingsBody): Promise<RoomRecord> {
  const rec = await requireLoaded(db, roomId)
  requireOwner(rec, userId)
  requireWaiting(rec)
  const game = getServerGame(rec.room.game_id)
  const merged: GameSettings = { ...parseRoomSettings(rec.room), ...(body.settings ?? {}) } as GameSettings
  const name = body.name === undefined ? undefined : (cleanText(body.name, 1, MAX_ROOM_NAME_LENGTH) ?? fail('invalid_body'))
  if (body.durationMinutes !== undefined && !durationsFor(getGameMeta(rec.room.game_id) ?? {}).includes(body.durationMinutes)) fail('invalid_body')
  await updateRoomConfig(db, {
    roomId,
    ownerId: userId,
    name,
    durationMinutes: body.durationMinutes,
    settingsJson: body.settings === undefined ? undefined : JSON.stringify(game.parseSettings(merged)),
  })
  return requireLoaded(db, roomId)
}

export async function kickMember(db: D1Database, userId: number, roomId: number, targetId: number): Promise<RoomRecord> {
  const rec = await requireLoaded(db, roomId)
  requireOwner(rec, userId)
  requireWaiting(rec)
  if (targetId === userId) fail('bad_request')
  requireMember(rec, targetId)
  await removeMember(db, roomId, targetId)
  return requireLoaded(db, roomId)
}

export async function startRoom(db: D1Database, userId: number, roomId: number): Promise<RoomRecord> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const rec = await requireLoaded(db, roomId)
    requireOwner(rec, userId)
    requireWaiting(rec)
    const game = getServerGame(rec.room.game_id)
    const players = rec.members.filter((m) => m.role === 'player')
    if (players.length < game.meta.minPlayers) fail('min_players')
    // The owner's start press is their own confirmation; every other contestant must be ready.
    if (players.some((p) => p.user_id !== rec.room.owner_id && p.is_ready !== 1)) fail('players_not_ready')
    const now = clock()
    const plan = game.planStart({
      settings: parseRoomSettings(rec.room),
      contestants: players.map((p) => ({ userId: p.user_id, username: p.username })),
      now,
      rng: secureRng(),
    })
    // Give contestants without a pick the first still-free option.
    const choices: Array<{ userId: number; choice: string }> = []
    const spec = game.meta.memberChoice
    if (spec) {
      const used = new Set(rec.members.map((m) => m.choice).filter((c): c is string => !!c))
      for (const p of players) {
        if (p.choice) continue
        const free = spec.options.find((o) => !spec.unique || !used.has(o.id)) ?? spec.options[0]
        if (!free) continue
        used.add(free.id)
        choices.push({ userId: p.user_id, choice: free.id })
      }
    }
    const ok = await startRoomWrite(db, {
      roomId,
      now,
      secretJson: plan.secret === undefined ? null : JSON.stringify(plan.secret),
      gameStateJson: plan.gameState === undefined ? null : JSON.stringify(plan.gameState),
      stateVersion: plan.gameState === undefined ? 0 : 1,
      memberState: plan.memberState,
      minPlayers: game.meta.minPlayers,
      roster: players.map((p) => p.user_id),
      choices,
    })
    if (ok) return (await reload(db, roomId)) ?? fail('not_found')
  }
  return fail('conflict') // the roster kept changing under the owner's feet
}
