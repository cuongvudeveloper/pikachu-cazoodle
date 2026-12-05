// Client helpers for the Cờ tỷ phú match: players joined with their room member and character,
// the board geometry shared by the 2D grid and the 3D texture, money format and event sentences.
import type { RoomView } from '../../../shared/api'
import { LUDO_CHARACTERS } from '../../../shared/games/ludo/characters'
import { BOARD, GROUP_SQUARES, STATIONS, UTILITIES } from '../../../shared/games/typhu/board'
import { CARDS, DECK_NAMES } from '../../../shared/games/typhu/cards'
import { isTyphuState, rentFor } from '../../../shared/games/typhu/engine'
import type { TyphuEvent, TyphuPlayer, TyphuState } from '../../../shared/games/typhu/types'

export interface PlayerInfo {
  idx: number
  player: TyphuPlayer
  name: string
  color: string
  badge: string
  characterId: string | null
}

/** Strong, well-separated colours for players without a character or whose colour clashes. */
const FALLBACK_COLORS = ['#d32f2f', '#1e63d6', '#1f9d55', '#e67e00', '#7b3fe4', '#d6338a', '#0d8f8f', '#8d5524']

function rgbOf(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

/** Rough perceived distance between two colours ("redmean"); below ~150 they are easy to mix up. */
export function colorDistance(a: string, b: string): number {
  const [r1, g1, b1] = rgbOf(a)
  const [r2, g2, b2] = rgbOf(b)
  const rm = (r1 + r2) / 2
  const [dr, dg, db] = [r1 - r2, g1 - g2, b1 - b2]
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db)
}

const MIN_DISTANCE = 150

/**
 * One colour per player, each easy to tell apart: the character's own colour unless it is too close
 * to an earlier player's, in which case the first fallback colour far from all of them.
 */
export function distinctColors(wanted: ReadonlyArray<string | null>): string[] {
  const out: string[] = []
  const clear = (c: string) => out.every((o) => colorDistance(o, c) >= MIN_DISTANCE)
  wanted.forEach((c, idx) => {
    if (c && /^#[0-9a-f]{6}$/i.test(c) && clear(c)) out.push(c)
    else out.push(FALLBACK_COLORS.find(clear) ?? FALLBACK_COLORS[idx % FALLBACK_COLORS.length])
  })
  return out
}

export function readTyphuState(room: RoomView): TyphuState | null {
  return isTyphuState(room.gameState) ? room.gameState : null
}

export function buildInfos(state: TyphuState, room: RoomView): PlayerInfo[] {
  const characters = state.players.map((player) => {
    const member = room.members.find((m) => m.user.username === player.username)
    return LUDO_CHARACTERS.find((c) => c.id === member?.choice)
  })
  const colors = distinctColors(characters.map((c) => c?.color ?? null))
  return state.players.map((player, idx) => {
    const member = room.members.find((m) => m.user.username === player.username)
    const character = characters[idx]
    const name = member?.user.displayName ?? player.username
    return {
      idx,
      player,
      name,
      color: colors[idx],
      badge: character?.badge ?? name.slice(0, 2).toUpperCase(),
      characterId: character?.id ?? null,
    }
  })
}

/** "$1.500" style amounts. */
export function money(n: number): string {
  return `$${Math.round(n).toLocaleString('vi-VN')}`
}

const ICONS: Partial<Record<string, string>> = {
  go: '🏁',
  chance: '❓',
  chest: '🎁',
  tax: '💸',
  jail: '🚔',
  parking: '🅿️',
  gotojail: '👮',
  station: '🚆',
}

/** Picture of each place: a landmark, dish or sight it is known for. */
const PLACE_ICONS: Record<string, string> = {
  'Hà Giang': '🏔️',
  'Cao Bằng': '🌊',
  'Điện Biên': '🎖️',
  'Lai Châu': '🌾',
  'Lào Cai': '🚡',
  'Ninh Bình': '🛶',
  'Thanh Hóa': '🏖️',
  'Nghệ An': '🪷',
  'Quảng Bình': '🦇',
  Huế: '🏯',
  'Hội An': '🏮',
  'Quy Nhơn': '🗼',
  'Nha Trang': '🐠',
  'Đà Lạt': '🌸',
  'Phú Quốc': '🏝️',
  'Vũng Tàu': '⛪',
  'Côn Đảo': '🐢',
  'Hạ Long': '⛵',
  'Hải Phòng': '⚓',
  'Đà Nẵng': '🌉',
  'Hà Nội': '🏛️',
  'TP. Hồ Chí Minh': '🏙️',
}

/** Picture drawn on every square (2D grid and 3D texture). */
export function squareIcon(square: number): string {
  const sq = BOARD[square]
  if (sq.kind === 'lot') return PLACE_ICONS[sq.name] ?? '📍'
  if (sq.kind === 'utility') return square === 12 ? '💡' : '🚰'
  return ICONS[sq.kind] ?? ''
}

export const squareName = (square: number): string => BOARD[square]?.name ?? `Ô ${square}`

/** Grid cell (0..10) of a square on the 11x11 board: Xuất phát bottom right, play goes clockwise. */
export function cellOf(square: number): { row: number; col: number } {
  if (square <= 10) return { row: 10, col: 10 - square }
  if (square <= 20) return { row: 10 - (square - 10), col: 0 }
  if (square <= 30) return { row: 0, col: square - 20 }
  return { row: square - 30, col: 10 }
}

/** Square at a grid cell, or null for the centre. */
export function squareAt(row: number, col: number): number | null {
  for (let sq = 0; sq < BOARD.length; sq++) {
    const c = cellOf(sq)
    if (c.row === row && c.col === col) return sq
  }
  return null
}

/** Which board edge a square sits on (the colour band faces the centre). */
export function sideOf(square: number): 'bottom' | 'left' | 'top' | 'right' | 'corner' {
  if (square % 10 === 0) return 'corner'
  if (square < 10) return 'bottom'
  if (square < 20) return 'left'
  if (square < 30) return 'top'
  return 'right'
}

export function cardText(deck: 'chance' | 'chest', card: number): string {
  return CARDS[deck][card]?.text ?? ''
}

/** One Vietnamese sentence per log event. */
export function describeEvent(e: TyphuEvent, nameOf: (u: string) => string): string {
  const n = (u: string | null) => (u === null ? 'Ngân hàng' : nameOf(u))
  switch (e.type) {
    case 'roll':
      return `${n(e.user)} gieo được ${e.dice[0]} + ${e.dice[1]}${e.dice[0] === e.dice[1] ? ' (đôi)' : ''}.`
    case 'move':
      return `${n(e.user)} đến ${squareName(e.to)}.`
    case 'salary':
      return `${n(e.user)} qua Xuất phát, nhận ${money(e.amount)}.`
    case 'buy':
      return `${n(e.user)} mua ${squareName(e.square)} giá ${money(e.price)}.`
    case 'rent':
      return `${n(e.user)} trả ${n(e.owner)} ${money(e.amount)} tiền thuê ${squareName(e.square)}.`
    case 'tax':
      return `${n(e.user)} nộp ${squareName(e.square)} ${money(e.amount)}.`
    case 'card':
      return `${n(e.user)} rút thẻ ${DECK_NAMES[e.deck]}: ${cardText(e.deck, e.card)}`
    case 'jail':
      return e.reason === 'doubles' ? `${n(e.user)} đổ đôi 3 lần, vào tù.` : `${n(e.user)} vào tù.`
    case 'unjail':
      return e.how === 'doubles' ? `${n(e.user)} gieo được đôi, ra tù.` : e.how === 'card' ? `${n(e.user)} dùng thẻ ra tù miễn phí.` : `${n(e.user)} nộp phạt ${money(50)} ra tù.`
    case 'pot':
      return `${n(e.user)} nhận hũ tiền Bãi đỗ xe ${money(e.amount)}.`
    case 'build':
      return `${n(e.user)} xây ${e.houses === 5 ? 'khách sạn' : `nhà thứ ${e.houses}`} ở ${squareName(e.square)}.`
    case 'sell':
      return `${n(e.user)} bán nhà ở ${squareName(e.square)} (còn ${e.houses}).`
    case 'mortgage':
      return `${n(e.user)} cầm cố ${squareName(e.square)}.`
    case 'unmortgage':
      return `${n(e.user)} chuộc lại ${squareName(e.square)}.`
    case 'auction':
      return `Đấu giá ${squareName(e.square)}.`
    case 'bid':
      return `${n(e.user)} trả giá ${money(e.amount)}.`
    case 'won':
      return `${n(e.user)} thắng đấu giá ${squareName(e.square)} với ${money(e.amount)}.`
    case 'unsold':
      return `Không ai mua ${squareName(e.square)}.`
    case 'offer':
      return `${n(e.user)} đề nghị trao đổi với ${n(e.to)}.`
    case 'traded':
      return `${n(e.user)} đồng ý trao đổi với ${n(e.to)}.`
    case 'declined':
      return `${n(e.user)} từ chối trao đổi với ${n(e.to)}.`
    case 'counter':
      return `${n(e.user)} trả giá lại với ${n(e.to)}.`
    case 'pay':
      return `${n(e.user)} trả nợ ${n(e.to)} ${money(e.amount)}.`
    case 'bankrupt':
      return `${n(e.user)} phá sản${e.to ? `, tài sản thuộc về ${n(e.to)}` : ''}.`
    case 'timeout':
      return `${n(e.user)} hết giờ, máy làm thay.`
    case 'win':
      return `${n(e.user)} trở thành tỷ phú!`
  }
}

/** Readable text colour on a hex background. */
export function textOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#0d1020'
  const v = parseInt(m[1], 16)
  const lum = (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255
  return lum > 0.6 ? '#0d1020' : '#ffffff'
}

/** Every square of the same set as `square`: the lot's colour group, all stations or both utilities. */
export function setOf(square: number): readonly number[] {
  const sq = BOARD[square]
  if (sq?.kind === 'lot') return GROUP_SQUARES[sq.group]
  if (sq?.kind === 'station') return STATIONS
  if (sq?.kind === 'utility') return UTILITIES
  return []
}

/**
 * Short label printed on an owned square so players see at a glance what landing there costs:
 * the current rent of a lot or station, the dice multiplier of a utility. Null when the square
 * has no owner or is mortgaged (no rent).
 */
export function rentTag(state: TyphuState, square: number): string | null {
  const deed = state.deeds[square]
  if (!deed?.owner || deed.mortgaged) return null
  if (BOARD[square]?.kind === 'utility') return `×${rentFor(state, square, 1)}`
  const rent = rentFor(state, square, 0)
  return rent > 0 ? money(rent) : null
}

/** Chance in % (0..100) of each dice total 2..12 with two fair dice. */
export const totalChance = (total: number): number => (total < 2 || total > 12 ? 0 : ((6 - Math.abs(total - 7)) / 36) * 100)

export interface RollRisk {
  /** % chance that the next roll ends on a property of another player that charges rent. */
  chance: number
  /** The most expensive such square in reach, with its rent and % chance. */
  worst: { square: number; rent: number; chance: number } | null
}

/**
 * Risk of the next plain roll for a player outside jail: rent squares of other players 2..12 steps
 * ahead. A hint only: it ignores doubles, cards and moves after landing.
 */
export function rollRisk(state: TyphuState, username: string): RollRisk {
  const p = state.players.find((x) => x.username === username)
  if (!p || p.inJail || p.bankrupt) return { chance: 0, worst: null }
  let chance = 0
  let worst: RollRisk['worst'] = null
  for (let total = 2; total <= 12; total++) {
    const square = (p.position + total) % BOARD.length
    const deed = state.deeds[square]
    if (!deed?.owner || deed.owner === username) continue
    const rent = rentFor(state, square, total)
    if (rent <= 0) continue
    const c = totalChance(total)
    chance += c
    if (!worst || rent > worst.rent) worst = { square, rent, chance: c }
  }
  return { chance, worst }
}
