// Joins engine seats with room members and their chosen character (colour, badge, effect).
import type { RoomMember, RoomView } from '../../../shared/api'
import { LUDO_CHARACTERS } from '../../../shared/games/ludo/characters'
import { isLudoState, scoreOf } from '../../../shared/games/ludo/engine'
import type { LudoSeatState, LudoState } from '../../../shared/games/ludo/types'

export type CaptureEffect = 'ball' | 'skill' | 'rocket'

export interface SeatInfo {
  /** Index into state.seats. */
  idx: number
  seat: LudoSeatState
  member: RoomMember | undefined
  name: string
  color: string
  badge: string
  characterLabel: string | null
  effect: CaptureEffect
}

const FALLBACK_COLORS = ['#d24a3e', '#3a86ff', '#2fa882', '#e1b75a']

export function toEffect(value: string | undefined): CaptureEffect {
  return value === 'skill' || value === 'rocket' ? value : 'ball'
}

/** Readable text colour (dark or light) on a hex background. */
export function textOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#0d1020'
  const n = parseInt(m[1], 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.6 ? '#0d1020' : '#ffffff'
}

export function buildSeatInfos(state: LudoState, room: RoomView): SeatInfo[] {
  return state.seats.map((seat, idx) => {
    const member = room.members.find((m) => m.user.username === seat.username)
    const character = LUDO_CHARACTERS.find((c) => c.id === member?.choice)
    return {
      idx,
      seat,
      member,
      name: member?.user.displayName ?? seat.username,
      color: character?.color ?? FALLBACK_COLORS[seat.seat % FALLBACK_COLORS.length],
      badge: character?.badge ?? (member?.user.displayName ?? seat.username).slice(0, 2).toUpperCase(),
      characterLabel: character?.label ?? null,
      effect: toEffect(character?.effect),
    }
  })
}

/** Narrow room.gameState defensively. */
export function readLudoState(room: RoomView): LudoState | null {
  return isLudoState(room.gameState) ? room.gameState : null
}

/** Điểm chuồng (home steps) and điểm đường (track progress) of a seat. */
export function seatScore(seat: LudoSeatState): { home: number; track: number } {
  return scoreOf(seat.horses)
}
