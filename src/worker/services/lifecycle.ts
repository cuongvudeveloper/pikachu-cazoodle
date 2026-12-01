// Applies everything that happens to a room without a request: the clock, the game's own lazy
// rules and the "nobody left" rule, then settles finished rooms into match history.
import { eliminateMembers, finishIfNoContestants, finishRoomRow, loadRoom, type RoomRecord } from '../db/rooms'
import { getServerGame } from '../games'
import { STALE_PLAYER_MS } from '../games/pikachu'
import { now as clock } from '../clock'
import { isSettleDue, recordFinishedRoom } from './matchRecording'
import { isPastClock, parseRoomSettings, roomEndsAt, toSnapshot } from './roomState'

/** Loads a room and brings it up to date (lazy transitions + settling). Null when it does not exist. */
export async function refreshRoom(db: D1Database, roomId: number, now = clock()): Promise<RoomRecord | null> {
  let rec = await loadRoom(db, roomId)
  if (!rec) return null
  if (rec.room.status === 'playing') {
    if (await reconcileRunning(db, rec, now)) rec = (await loadRoom(db, roomId)) ?? rec
  }
  return settle(db, rec, now)
}

/** Records the match of a finished room once its settle window has passed. */
export async function settle(db: D1Database, rec: RoomRecord, now: number): Promise<RoomRecord> {
  if (!isSettleDue(rec, now)) return rec
  await recordFinishedRoom(db, rec, now)
  return (await loadRoom(db, rec.room.id)) ?? rec
}

/** Re-reads a room after a write (no reconcile) and settles it if it just finished. */
export async function reload(db: D1Database, roomId: number, now = clock()): Promise<RoomRecord | null> {
  const rec = await loadRoom(db, roomId)
  return rec ? settle(db, rec, now) : null
}

/** Eliminates contestants and closes the room when nobody is left. */
export async function applyEliminations(db: D1Database, roomId: number, userIds: number[], now: number): Promise<void> {
  await eliminateMembers(db, roomId, userIds)
  await finishIfNoContestants(db, roomId, now)
}

/**
 * End time of a room that finished because nobody was left: the moment the last contestant went
 * silent (last heartbeat + the stale window), never later than the clock or the read time.
 */
function lazyEndTime(rec: RoomRecord, now: number): number {
  const room = rec.room
  const startedAt = room.started_at ?? now
  const lastSeen = Math.max(startedAt, ...rec.members.filter((m) => m.role === 'player').map((m) => m.last_seen_at))
  return Math.min(roomEndsAt(room) ?? now, Math.max(startedAt, lastSeen + STALE_PLAYER_MS), now)
}

/** Returns true when anything was written. */
async function reconcileRunning(db: D1Database, rec: RoomRecord, now: number): Promise<boolean> {
  const room = rec.room
  if (isPastClock(room, now)) {
    // The clock decides: the end time (not the read time) is the recorded end.
    return finishRoomRow(db, room.id, roomEndsAt(room) ?? now)
  }
  const game = getServerGame(room.game_id)
  if (!game.reconcile) return finishIfNoContestants(db, room.id, lazyEndTime(rec, now))

  const outcome = await game.reconcile({ db, room: toSnapshot(rec), settings: parseRoomSettings(room), now })
  const eliminate = (outcome.eliminate ?? []).filter((id) =>
    rec.members.some((m) => m.user_id === id && m.role === 'player' && m.state !== 'eliminated')
  )
  let changed = outcome.gameState !== undefined && outcome.stateVersion !== room.state_version
  if (eliminate.length > 0) {
    await eliminateMembers(db, room.id, eliminate)
    changed = true
  }
  if (outcome.finished) return (await finishRoomRow(db, room.id, now)) || changed
  return (await finishIfNoContestants(db, room.id, lazyEndTime(rec, now))) || changed
}
