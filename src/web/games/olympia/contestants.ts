// Joins Olympia players with room members and their chosen character, plus the Vietnamese labels
// of rounds and subjects. No React, no three.js.
import type { RoomMember, RoomView } from '../../../shared/api'
import { LUDO_CHARACTERS } from '../../../shared/games/ludo/characters'
import { isOlympiaState } from '../../../shared/games/olympia/engine'
import type { OlympiaPlayer, OlympiaRound, OlympiaState } from '../../../shared/games/olympia/types'

export interface Contestant {
  idx: number
  player: OlympiaPlayer
  member: RoomMember | undefined
  name: string
  color: string
  badge: string
  /** memberChoice id (a Ludo character), drawn on the podium. */
  characterId: string | null
}

const FALLBACK_COLORS = ['#d24a3e', '#3a86ff', '#2fa882', '#e1b75a']

export function buildContestants(state: OlympiaState, room: RoomView): Contestant[] {
  return state.players.map((player, idx) => {
    const member = room.members.find((m) => m.user.username === player.username)
    const character = LUDO_CHARACTERS.find((c) => c.id === member?.choice)
    const name = member?.user.displayName ?? player.username
    return {
      idx,
      player,
      member,
      name,
      color: character?.color ?? FALLBACK_COLORS[idx % FALLBACK_COLORS.length]!,
      badge: character?.badge ?? name.slice(0, 2).toUpperCase(),
      characterId: member?.choice ?? null,
    }
  })
}

/** Narrow room.gameState defensively. */
export function readOlympiaState(room: RoomView): OlympiaState | null {
  return isOlympiaState(room.gameState) ? room.gameState : null
}

export const ROUND_TITLES: Record<OlympiaRound, string> = {
  KD1: 'Khởi động',
  KD2: 'Khởi động',
  VCNV: 'Vượt chướng ngại vật',
  VD: 'Về đích',
}

export const ROUND_PARTS: Record<OlympiaRound, string> = {
  KD1: 'Phần thi riêng: lần lượt mỗi thí sinh trả lời 6 câu hỏi. Đúng được 10 điểm.',
  KD2: 'Phần thi chung: 12 câu hỏi bấm chuông. Đúng +10 điểm, sai −5 điểm.',
  VCNV: 'Lần lượt chọn hàng ngang, mọi thí sinh cùng trả lời. Mỗi đáp án đúng được 10 điểm.',
  VD: 'Chọn gói 3 câu 20 hoặc 30 điểm và Ngôi sao hy vọng. Trả lời sai, đối thủ được giành quyền.',
}

const SUBJECTS: Record<string, string> = {
  'General/Social': 'Hiểu biết chung',
  Math: 'Toán học',
  English: 'Tiếng Anh',
  Literature: 'Văn học',
  History: 'Lịch sử',
  Geography: 'Địa lý',
  Physics: 'Vật lý',
  Chemistry: 'Hóa học',
  Biology: 'Sinh học',
  'Art/Sports': 'Nghệ thuật · Thể thao',
  'Logic/IQ': 'Logic · IQ',
}

export function subjectLabel(subject: string): string {
  return SUBJECTS[subject] ?? subject
}

/** Signed points, e.g. "+10", "−5", "0". */
export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0'
}
