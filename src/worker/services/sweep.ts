// Lazy housekeeping run on list/leaderboard reads (throttled): finish rooms past their clock,
// record finished rooms nobody opened again, drop idle waiting members.
import { deleteOldFinishedRooms, findRoomsPastClock, findUnrecordedFinished } from '../db/rooms'
import { purgeExpiredSessions } from '../db/sessions'
import { now as clock } from '../clock'
import { refreshRoom } from './lifecycle'
import { sweepIdleWaiting } from './roomActions'

const MIN_INTERVAL_MS = 5_000
const RETENTION_INTERVAL_MS = 60 * 60_000
/** Recorded finished rooms (and their chat/members) are dropped after this long; matches stay. */
const ROOM_RETENTION_MS = 14 * 24 * 60 * 60_000
let lastSweep = 0
let lastRetention = 0

export function resetSweepThrottle(): void {
  lastSweep = 0
  lastRetention = 0
}

export async function sweepRooms(db: D1Database, force = false): Promise<void> {
  const now = clock()
  if (!force && now - lastSweep < MIN_INTERVAL_MS && now >= lastSweep) return
  lastSweep = now
  await sweepIdleWaiting(db, now, true)
  const ids = [
    ...(await findRoomsPastClock(db, now, 10)),
    ...(await findUnrecordedFinished(db, now, 10)).map((r) => r.id),
  ]
  for (const id of new Set(ids)) await refreshRoom(db, id, now)
  if (now - lastRetention >= RETENTION_INTERVAL_MS || now < lastRetention) {
    lastRetention = now
    await deleteOldFinishedRooms(db, now - ROOM_RETENTION_MS, 100)
    await purgeExpiredSessions(db, now)
  }
}
