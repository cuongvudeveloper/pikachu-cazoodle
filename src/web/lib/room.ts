// Pure room rules used by the room page: who may do what in the waiting view.
import type { RoomMember, RoomView } from '../../shared/api'
import type { GameMeta } from '../../shared/games/types'

export interface RoomPermissions {
  isMember: boolean
  isOwner: boolean
  isPlayer: boolean
  playerCount: number
  spectatorCount: number
  seatsLeft: number
  canStart: boolean
  /** Contestants other than the owner who have not confirmed they are ready. */
  notReadyCount: number
  /** Vietnamese explanation shown next to a disabled start button. */
  startHint: string | null
  canEditSettings: boolean
  canKick: (member: RoomMember) => boolean
  canSwitchToPlayer: boolean
  /** Choice ids taken by OTHER members (only when the game's choices are unique). */
  takenChoices: Set<string>
}

export function getRoomPermissions(
  room: RoomView,
  meta: GameMeta | undefined,
  myUserId: number | null,
): RoomPermissions {
  const me = room.me
  const waiting = room.status === 'waiting'
  const players = room.members.filter((m) => m.role === 'player')
  const playerCount = players.length
  const maxPlayers = meta?.maxPlayers ?? Infinity
  const minPlayers = meta?.minPlayers ?? 1
  const isOwner = !!me?.isOwner
  const enough = playerCount >= minPlayers
  // The owner's start press is their own confirmation.
  const notReadyCount = players.filter((m) => m.user.id !== room.ownerId && !m.ready).length

  let startHint: string | null = null
  if (isOwner && waiting && !enough) {
    startHint = `Cần ít nhất ${minPlayers} người chơi để bắt đầu (đang có ${playerCount}).`
  } else if (isOwner && waiting && notReadyCount > 0) {
    startHint = `Còn ${notReadyCount} người chơi chưa sẵn sàng.`
  }

  const takenChoices = new Set<string>()
  if (meta?.memberChoice?.unique) {
    for (const m of room.members) {
      if (m.choice && m.user.id !== myUserId) takenChoices.add(m.choice)
    }
  }

  return {
    isMember: !!me,
    isOwner,
    isPlayer: me?.role === 'player',
    playerCount,
    spectatorCount: room.members.length - playerCount,
    seatsLeft: Math.max(0, maxPlayers - playerCount),
    canStart: isOwner && waiting && enough && notReadyCount === 0,
    notReadyCount,
    startHint,
    canEditSettings: isOwner && waiting,
    canKick: (m) => isOwner && waiting && m.user.id !== room.ownerId && m.user.id !== myUserId,
    canSwitchToPlayer: waiting && playerCount < maxPlayers,
    takenChoices,
  }
}
