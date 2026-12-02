import type { GameId } from '../../shared/games/types'
import { getGameMeta } from '../../shared/games'
import { findQuickplayCandidates, type RoomRecord } from '../db/rooms'
import { ApiException, fail } from '../http/errors'
import { createRoom, findLockedRoomId, joinRoom, sweepIdleWaiting } from './roomActions'
import { refreshRoom } from './lifecycle'
import { findMember } from './roomState'

/** Joins the fullest public waiting quick-play room with a free seat, else creates one. */
export async function quickPlay(db: D1Database, userId: number, gameId: GameId): Promise<RoomRecord> {
  const meta = getGameMeta(gameId) ?? fail('not_found')
  if (await findLockedRoomId(db, userId)) fail('locked_in_match')
  await sweepIdleWaiting(db)
  for (const id of await findQuickplayCandidates(db, gameId, meta.maxPlayers, 5)) {
    const rec = await refreshRoom(db, id)
    if (!rec || rec.room.status !== 'waiting') continue // started or gone meanwhile
    if (findMember(rec, userId)) return rec
    try {
      return await joinRoom(db, userId, id, {})
    } catch (err) {
      // Only a room that filled up or closed meanwhile is skipped; anything else is a real error.
      if (err instanceof ApiException && (err.code === 'not_found' || err.code === 'room_full' || err.code === 'room_finished' || err.code === 'room_not_waiting')) continue
      throw err
    }
  }
  return createRoom(
    db,
    userId,
    { gameId, name: 'Phòng nhanh', durationMinutes: meta.defaultDurationMinutes },
    { quickplay: true }
  )
}
