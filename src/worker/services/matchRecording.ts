// Turns a finished room into ONE match record (history, stats, ratings), idempotently.
import type { RoomRecord } from '../db/rooms'
import { loadRatings, markRoomRecorded, recordRoomMatch, type ParticipantInput } from '../db/matches'
import { getServerGame } from '../games'
import { eloDeltas } from './ratings'
import { MINUTE_MS, parseRoomSettings, toSnapshot } from './roomState'

/** True when the finished room is ready to be recorded (settle window passed). */
export function isSettleDue(rec: RoomRecord, now: number): boolean {
  if (rec.room.status !== 'finished' || rec.room.recorded_at !== null) return false
  const game = getServerGame(rec.room.game_id)
  const ended = rec.room.ended_at ?? rec.room.started_at ?? now
  return now >= ended + game.settleMs
}

/** Records the room's match if it was not recorded yet. Never throws (retried on the next read). */
export async function recordFinishedRoom(db: D1Database, rec: RoomRecord, now: number): Promise<void> {
  try {
    const room = rec.room
    const game = getServerGame(room.game_id)
    const settings = parseRoomSettings(room)
    const results = game.results({ room: toSnapshot(rec), settings })
    if (results.length === 0 || room.started_at === null) {
      await markRoomRecorded(db, room.id, now)
      return
    }
    // Pikachu is client-authoritative: a match where nobody ever reported progress proves nothing.
    const everReported = room.game_id !== 'pikachu' || rec.members.some((m) => m.role === 'player' && m.progress_json !== null)
    const ranked = everReported && game.isRanked(settings, results.length)
    const winners = results.filter((r) => r.placement === 1).length
    const ratings = await loadRatings(db, room.game_id, results.map((r) => r.userId))
    const deltas = ranked
      ? eloDeltas(results.map((r) => ({ userId: r.userId, placement: r.placement, rating: ratings.get(r.userId) ?? 1000 })))
      : new Map<number, number>()
    const participants: ParticipantInput[] = results.map((r) => {
      const before = ratings.get(r.userId) ?? 1000
      return {
        userId: r.userId,
        placement: r.placement,
        score: Math.trunc(r.score),
        eliminated: r.eliminated,
        ratingBefore: before,
        ratingAfter: before + (deltas.get(r.userId) ?? 0),
        details: r.details,
        win: r.placement === 1 && winners === 1 && results.length >= 2,
      }
    })
    const endedAt = room.ended_at ?? now
    await recordRoomMatch(
      db,
      room.id,
      {
        roomId: room.id,
        gameId: room.game_id,
        roomName: room.name,
        mode: 'room',
        ranked,
        settingsJson: room.settings_json,
        startedAt: room.started_at,
        endedAt,
        durationSeconds: Math.max(
          0,
          Math.min(Math.round((endedAt - room.started_at) / 1000), room.duration_minutes === 0 ? Infinity : (room.duration_minutes * MINUTE_MS) / 1000)
        ),
        participants,
      },
      now
    )
  } catch (err) {
    console.error(`room ${rec.room.id}: recording the match failed`, err)
  }
}
