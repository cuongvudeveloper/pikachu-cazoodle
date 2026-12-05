// Lazy housekeeping run on list/leaderboard reads (throttled): finish rooms past their clock,
// record finished rooms nobody opened again, drop idle waiting members and expired data.
import { purgeExpiredOlympiaSeen } from '../db/olympia'
import { deleteOldFinishedRooms } from '../db/rooms'
import { purgeExpiredSessions } from '../db/sessions'
import { purgeVoice } from '../db/voice'
import { now as clock } from '../clock'
import { refreshRoom } from './lifecycle'
import { sweepIdleAndScan } from './roomActions'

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
  // One D1 round trip for the whole scan; the hourly retention work below stays rare.
  for (const id of await sweepIdleAndScan(db, now, 10)) await refreshRoom(db, id, now)
  if (now - lastRetention >= RETENTION_INTERVAL_MS || now < lastRetention) {
    lastRetention = now
    await deleteOldFinishedRooms(db, now - ROOM_RETENTION_MS, 100)
    await purgeExpiredSessions(db, now)
    await purgeVoice(db, now)
    await purgeExpiredOlympiaSeen(db, now)
  }
}
