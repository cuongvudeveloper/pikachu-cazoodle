import type { RoomMember, RoomSummary, RoomView } from '../../shared/api'
import { getGameMeta } from '../../shared/games'
import type { RoomListRow, RoomRecord } from '../db/rooms'
import { parseJsonSafe } from '../db/util'
import { toUserPublic } from '../db/users'
import { getServerGame } from '../games'
import { isPastClock, parseRoomSettings, roomEndsAt } from './roomState'

export const ONLINE_MS = 30_000

/**
 * Builds the client view of a room. Secrets (secret_json) are never read here. While the room runs,
 * other contestants' live progress goes through the game's redactProgress for viewers who must not
 * copy it (active contestants and anyone who is not seated).
 */
export function toRoomView(rec: RoomRecord, viewerId: number | null, matchId: number | null, now: number): RoomView {
  const r = rec.room
  const game = getServerGame(r.game_id)
  const viewer = viewerId === null ? null : rec.members.find((m) => m.user_id === viewerId) ?? null
  const mustRedact =
    r.status === 'playing' &&
    !!game.redactProgress &&
    (viewer === null || (viewer.role === 'player' && viewer.state !== 'eliminated'))

  const members: RoomMember[] = rec.members.map((m) => {
    const raw = parseJsonSafe(m.progress_json)
    const progress = raw !== null && mustRedact && m.user_id !== viewerId ? game.redactProgress!(raw) : raw
    return {
      user: toUserPublic({ id: m.user_id, username: m.username, display_name: m.display_name, avatar_color: m.avatar_color, avatar_updated_at: m.avatar_updated_at, created_at: m.user_created_at }),
      role: m.role,
      state: m.state,
      choice: m.choice,
      ready: m.is_ready === 1,
      joinedAt: m.joined_at,
      online: now - m.last_seen_at <= ONLINE_MS,
      progress,
    }
  })
  return {
    id: r.id,
    name: r.name,
    gameId: r.game_id,
    status: r.status,
    hasPassword: r.password_hash !== null,
    ownerId: r.owner_id,
    durationMinutes: r.duration_minutes,
    settings: parseRoomSettings(r),
    createdAt: r.created_at,
    startedAt: r.started_at,
    endsAt: roomEndsAt(r),
    endedAt: r.ended_at,
    members,
    gameState: parseJsonSafe(r.game_state_json),
    matchId,
    me: viewer ? { role: viewer.role, state: viewer.state, isOwner: r.owner_id === viewer.user_id } : null,
  }
}

export function toSummary(row: RoomListRow, now: number): RoomSummary {
  const meta = getGameMeta(row.game_id)!
  return {
    id: row.id,
    name: row.name,
    gameId: row.game_id,
    // A playing room past its clock reads as finished even before something flips the row.
    status: isPastClock(row, now) ? 'finished' : row.status,
    hasPassword: row.password_hash !== null,
    owner:
      row.owner_id !== null && row.owner_username !== null
        ? toUserPublic({
            id: row.owner_id,
            username: row.owner_username,
            display_name: row.owner_display_name ?? row.owner_username,
            avatar_color: row.owner_avatar_color ?? '#c2410c',
            avatar_updated_at: row.owner_avatar_updated_at,
            created_at: row.owner_created_at ?? 0,
          })
        : null,
    players: row.players,
    spectators: row.spectators,
    maxPlayers: meta.maxPlayers,
    durationMinutes: row.duration_minutes,
    createdAt: row.created_at,
    startedAt: row.started_at,
  }
}
