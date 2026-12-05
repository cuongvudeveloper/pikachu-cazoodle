// Cờ tỷ phú board: 40 squares in the genre's classic layout (start, jail, free parking and "go to
// jail" corners; 22 lots in 8 colour groups, 4 stations, 2 utilities, 2 taxes, 3 + 3 card squares).
// Names, colours and the price/rent table are this project's own (Vietnamese places), not taken from
// any branded edition. Rent ratios follow the genre: houses scale rent steeply, a hotel is the top.
import { TYPHU_SQUARES } from './types'

export const START_CASH = 1500
export const SALARY = 200
export const JAIL_FINE = 50
/** Station rent by number of stations the owner holds (1..4). */
export const STATION_RENT = [25, 50, 100, 200] as const
/** Utility rent multiplier of the dice total by number of utilities owned (1..2). */
export const UTILITY_FACTOR = [4, 10] as const

export interface LotSquare {
  kind: 'lot'
  name: string
  /** Colour group 0..7. */
  group: number
  price: number
  /** Cost of one house (a hotel costs one more house step). */
  house: number
  /** Rent: bare lot, 1..4 houses, hotel. */
  rent: readonly [number, number, number, number, number, number]
}

export type Square =
  | { kind: 'go'; name: string }
  | LotSquare
  | { kind: 'station'; name: string; price: number }
  | { kind: 'utility'; name: string; price: number }
  | { kind: 'tax'; name: string; amount: number }
  | { kind: 'chance'; name: string }
  | { kind: 'chest'; name: string }
  | { kind: 'jail'; name: string }
  | { kind: 'parking'; name: string }
  | { kind: 'gotojail'; name: string }

export const GROUP_COLORS = ['#9a6b4f', '#4fb0c6', '#9b6cd1', '#e67e22', '#e0567a', '#e8c547', '#3aa56b', '#c23b32'] as const
export const GROUP_NAMES = ['Tây Bắc', 'Đông Bắc', 'Bắc Trung Bộ', 'Miền Trung', 'Nam Trung Bộ', 'Biển đảo', 'Duyên hải', 'Thủ đô'] as const

const lot = (name: string, group: number, price: number, house: number, rent: LotSquare['rent']): LotSquare => ({ kind: 'lot', name, group, price, house, rent })

export const BOARD: ReadonlyArray<Square> = [
  { kind: 'go', name: 'Xuất phát' },
  lot('Hà Giang', 0, 60, 50, [3, 15, 45, 130, 220, 320]),
  { kind: 'chest', name: 'Khí vận' },
  lot('Cao Bằng', 0, 70, 50, [5, 25, 70, 200, 330, 460]),
  { kind: 'tax', name: 'Thuế thu nhập', amount: 200 },
  { kind: 'station', name: 'Ga Hà Nội', price: 200 },
  lot('Điện Biên', 1, 100, 50, [6, 30, 90, 270, 400, 540]),
  { kind: 'chance', name: 'Cơ hội' },
  lot('Lai Châu', 1, 100, 50, [6, 30, 90, 270, 400, 540]),
  lot('Lào Cai', 1, 120, 50, [8, 40, 110, 300, 440, 600]),
  { kind: 'jail', name: 'Nhà tù' },
  lot('Ninh Bình', 2, 140, 100, [10, 50, 150, 440, 620, 760]),
  { kind: 'utility', name: 'Công ty Điện lực', price: 150 },
  lot('Thanh Hóa', 2, 140, 100, [10, 50, 150, 440, 620, 760]),
  lot('Nghệ An', 2, 160, 100, [12, 60, 180, 500, 700, 880]),
  { kind: 'station', name: 'Ga Vinh', price: 200 },
  lot('Quảng Bình', 3, 180, 100, [14, 70, 200, 550, 740, 940]),
  { kind: 'chest', name: 'Khí vận' },
  lot('Huế', 3, 180, 100, [14, 70, 200, 550, 740, 940]),
  lot('Hội An', 3, 200, 100, [16, 80, 220, 600, 800, 1000]),
  { kind: 'parking', name: 'Bãi đỗ xe' },
  lot('Quy Nhơn', 4, 220, 150, [18, 90, 250, 690, 870, 1040]),
  { kind: 'chance', name: 'Cơ hội' },
  lot('Nha Trang', 4, 220, 150, [18, 90, 250, 690, 870, 1040]),
  lot('Đà Lạt', 4, 240, 150, [20, 100, 300, 740, 920, 1100]),
  { kind: 'station', name: 'Ga Đà Nẵng', price: 200 },
  lot('Phú Quốc', 5, 260, 150, [22, 110, 330, 800, 970, 1150]),
  lot('Vũng Tàu', 5, 260, 150, [22, 110, 330, 800, 970, 1150]),
  { kind: 'utility', name: 'Công ty Cấp nước', price: 150 },
  lot('Côn Đảo', 5, 280, 150, [24, 120, 360, 850, 1020, 1200]),
  { kind: 'gotojail', name: 'Vào tù' },
  lot('Hạ Long', 6, 300, 200, [26, 130, 390, 900, 1100, 1280]),
  lot('Hải Phòng', 6, 300, 200, [26, 130, 390, 900, 1100, 1280]),
  { kind: 'chest', name: 'Khí vận' },
  lot('Đà Nẵng', 6, 320, 200, [28, 150, 450, 1000, 1200, 1400]),
  { kind: 'station', name: 'Ga Sài Gòn', price: 200 },
  { kind: 'chance', name: 'Cơ hội' },
  lot('Hà Nội', 7, 350, 200, [35, 175, 500, 1100, 1300, 1500]),
  { kind: 'tax', name: 'Thuế tiêu thụ đặc biệt', amount: 100 },
  lot('TP. Hồ Chí Minh', 7, 400, 200, [50, 200, 600, 1400, 1700, 2000]),
]

if (BOARD.length !== TYPHU_SQUARES) throw new Error('Cờ tỷ phú board must have 40 squares')

export type BuyableSquare = Extract<Square, { price: number }>

export function isBuyable(sq: Square): sq is BuyableSquare {
  return sq.kind === 'lot' || sq.kind === 'station' || sq.kind === 'utility'
}

/** Price of a buyable square, 0 otherwise. */
export function priceOf(square: number): number {
  const sq = BOARD[square]
  return sq && isBuyable(sq) ? sq.price : 0
}

/** Mortgage value: half the printed price. */
export const mortgageValue = (square: number): number => Math.floor(priceOf(square) / 2)
/** Paying off a mortgage costs the mortgage value plus 10% interest. */
export const unmortgageCost = (square: number): number => Math.ceil(mortgageValue(square) * 1.1)
/** Interest due when a mortgaged property changes hands. */
export const transferInterest = (square: number): number => Math.ceil(mortgageValue(square) * 0.1)

/** Squares of each colour group. */
export const GROUP_SQUARES: ReadonlyArray<ReadonlyArray<number>> = Array.from({ length: GROUP_COLORS.length }, (_, g) =>
  BOARD.flatMap((sq, i) => (sq.kind === 'lot' && sq.group === g ? [i] : [])),
)

export const STATIONS: ReadonlyArray<number> = BOARD.flatMap((sq, i) => (sq.kind === 'station' ? [i] : []))
export const UTILITIES: ReadonlyArray<number> = BOARD.flatMap((sq, i) => (sq.kind === 'utility' ? [i] : []))
export const BUYABLE: ReadonlyArray<number> = BOARD.flatMap((sq, i) => (isBuyable(sq) ? [i] : []))

export function lotAt(square: number): LotSquare | null {
  const sq = BOARD[square]
  return sq && sq.kind === 'lot' ? sq : null
}
