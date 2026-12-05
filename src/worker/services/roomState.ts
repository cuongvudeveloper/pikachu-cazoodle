// Pure helpers over stored room records: parsing, clocks and the lock rule.
import type { MemberRole, MemberState, RoomStatus } from '../../shared/api'
import { UNLIMITED_DURATION, type GameSettings } from '../../shared/games/types'
import type { MemberRow, RoomRecord, RoomRow } from '../db/rooms'
import { parseJsonSafe } from '../db/util'
import { getServerGame } from '../games'
import type { MemberSnapshot, RoomSnapshot } from '../games/types'

export const MINUTE_MS = 60_000

/** End of the room's clock; null before the start and for a room without a clock (duration 0). */
export function roomEndsAt(room: Pick<RoomRow, 'started_at' | 'duration_minutes'>): number | null {
  if (room.started_at === null || room.duration_minutes === UNLIMITED_DURATION) return null
  return room.started_at + room.duration_minutes * MINUTE_MS
}

/** True once a playing room has reached its end time. */
export function isPastClock(room: Pick<RoomRow, 'status' | 'started_at' | 'duration_minutes'>, now: number): boolean {
  const end = roomEndsAt(room)
  return room.status === 'playing' && end !== null && now >= end
}

/** An active contestant of a running match cannot leave or switch rooms. */
export function isLockedMember(
  status: RoomStatus,
  member: { role: MemberRole; state: MemberState } | null | undefined
): boolean {
  return status === 'playing' && !!member && member.role === 'player' && member.state !== 'eliminated'
}

export function parseRoomSettings(room: RoomRow): GameSettings {
  return getServerGame(room.game_id).parseSettings(parseJsonSafe(room.settings_json))
}

export function toMemberSnapshot(m: MemberRow): MemberSnapshot {
  return {
    userId: m.user_id,
    username: m.username,
    role: m.role,
    state: m.state,
    choice: m.choice,
    progress: parseJsonSafe(m.progress_json),
    joinedAt: m.joined_at,
    lastSeenAt: m.last_seen_at,
    lastProgressAt: m.last_progress_at,
    enteredAt: m.entered_at,
  }
}

/** `secretJson` is only passed by callers that loaded it (rooms.secret_json is not part of a RoomRecord). */
export function toSnapshot(rec: RoomRecord, secretJson: string | null = null): RoomSnapshot {
  const r = rec.room
  return {
    id: r.id,
    gameId: r.game_id,
    name: r.name,
    status: r.status,
    durationMinutes: r.duration_minutes,
    startedAt: r.started_at,
    endsAt: roomEndsAt(r),
    endedAt: r.ended_at,
    gameState: parseJsonSafe(r.game_state_json),
    secret: parseJsonSafe(secretJson),
    stateVersion: r.state_version,
    members: rec.members.map(toMemberSnapshot),
  }
}

export function findMember(rec: RoomRecord, userId: number): MemberRow | undefined {
  return rec.members.find((m) => m.user_id === userId)
}
