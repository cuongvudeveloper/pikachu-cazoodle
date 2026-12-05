// In-match traffic: server-authoritative actions, client-authoritative entry/progress, forfeit.
import type { EnterResponse } from '../../shared/api'
import { finishRoomRow, loadRoomSecret, type RoomRecord } from '../db/rooms'
import { secureRng } from '../auth/crypto'
import { now as clock } from '../clock'
import { getServerGame } from '../games'
import type { MemberSnapshot } from '../games/types'
import { fail } from '../http/errors'
import { applyEliminations, refreshRoom, reload, settle } from './lifecycle'
import { findMember, parseRoomSettings, toMemberSnapshot, toSnapshot } from './roomState'

const MAX_ACTION_ATTEMPTS = 3

async function loadMember(db: D1Database, roomId: number, userId: number): Promise<{ rec: RoomRecord; actor: MemberSnapshot }> {
  const rec = (await refreshRoom(db, roomId)) ?? fail('not_found')
  const m = findMember(rec, userId) ?? fail('not_member')
  return { rec, actor: toMemberSnapshot(m) }
}

function requireActiveContestant(rec: RoomRecord, actor: MemberSnapshot): void {
  if (rec.room.status !== 'playing') fail(rec.room.status === 'finished' ? 'game_over' : 'not_playing')
  if (actor.role !== 'player') fail('not_player')
  if (actor.state === 'eliminated') fail('eliminated')
}

/**
 * Plays one action. `gate` (the rate limit) runs alongside the room read instead of before it, and
 * the response is built from the state just saved instead of re-reading the room, so a normal
 * action costs one read and one write. Eliminations or a finished game still re-read the room.
 */
export async function performAction(db: D1Database, userId: number, roomId: number, body: unknown, gate?: Promise<void>): Promise<RoomRecord> {
  for (let attempt = 0; attempt < MAX_ACTION_ATTEMPTS; attempt++) {
    const [, loaded] = await Promise.all([attempt === 0 ? gate : undefined, loadMember(db, roomId, userId)])
    const { rec, actor } = loaded
    const game = getServerGame(rec.room.game_id)
    if (!game.handleAction) fail('not_supported')
    requireActiveContestant(rec, actor)
    const now = clock()
    const res = await game.handleAction({
      db, room: toSnapshot(rec), settings: parseRoomSettings(rec.room), actor, body, now, rng: secureRng(),
    })
    if (!res.ok) {
      if (res.retry) continue
      return fail(res.error)
    }
    if (res.eliminate.length === 0 && !res.finished) {
      return { ...rec, room: { ...rec.room, game_state_json: JSON.stringify(res.gameState), state_version: res.stateVersion } }
    }
    await applyEliminations(db, roomId, res.eliminate, now)
    if (res.finished) await finishRoomRow(db, roomId, now)
    return (await reload(db, roomId, now)) ?? fail('not_found')
  }
  return fail('conflict')
}

export async function enterMatch(db: D1Database, userId: number, roomId: number): Promise<EnterResponse> {
  const { rec, actor } = await loadMember(db, roomId, userId)
  const game = getServerGame(rec.room.game_id)
  if (!game.enter) fail('not_supported')
  requireActiveContestant(rec, actor)
  const now = clock()
  const settings = parseRoomSettings(rec.room)
  const secret = await loadRoomSecret(db, roomId)
  const res = await game.enter({ db, room: toSnapshot(rec, secret), settings, actor, now })
  if (!res.ok) {
    if (res.eliminate) await applyEliminations(db, roomId, res.eliminate, now)
    await reload(db, roomId, now)
    return fail(res.error)
  }
  const endsAt = toSnapshot(rec).endsAt ?? now
  return { boards: res.boards, settings, startedAt: rec.room.started_at ?? now, endsAt, serverNow: now }
}

export async function submitProgress(db: D1Database, userId: number, roomId: number, body: unknown): Promise<RoomRecord> {
  const { rec, actor } = await loadMember(db, roomId, userId)
  const game = getServerGame(rec.room.game_id)
  if (!game.onProgress) fail('not_supported')
  const now = clock()
  const res = await game.onProgress({ db, room: toSnapshot(rec), settings: parseRoomSettings(rec.room), actor, body, now })
  if (!res.ok) {
    if (res.eliminate) await applyEliminations(db, roomId, res.eliminate, now)
    return fail(res.error)
  }
  // The room was loaded a moment ago, so only the actor's own row changed: patch it in memory
  // instead of paying a second full read on every progress poll (1.5 s per contestant).
  if (res.saved) {
    const mine = findMember(rec, userId)
    if (mine) {
      mine.progress_json = res.saved.progressJson
      mine.last_progress_at = res.saved.at
      mine.last_seen_at = res.saved.at
    }
  }
  return settle(db, rec, now)
}

/** A contestant quits the running match: out, with their score kept. Anything else is a no-op. */
export async function forfeitMatch(db: D1Database, userId: number, roomId: number): Promise<void> {
  const { rec, actor } = await loadMember(db, roomId, userId)
  if (rec.room.status !== 'playing' || actor.role !== 'player' || actor.state === 'eliminated') return
  const now = clock()
  const game = getServerGame(rec.room.game_id)
  const out = game.forfeit
    ? await game.forfeit({ db, room: toSnapshot(rec), settings: parseRoomSettings(rec.room), actor, now })
    : {}
  await applyEliminations(db, roomId, [userId], now)
  if (out.finished) await finishRoomRow(db, roomId, now)
  await reload(db, roomId, now)
}

/** Heartbeat + lazy reconcile for a member. */
export async function syncRoom(db: D1Database, userId: number, roomId: number): Promise<RoomRecord> {
  const now = clock()
  const rec = (await refreshRoom(db, roomId, now, userId)) ?? fail('not_found')
  if (!findMember(rec, userId)) fail('not_member')
  return rec
}
