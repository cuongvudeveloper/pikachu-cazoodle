// Pure board geometry for the Cờ cá ngựa client: maps engine progress values onto the 15x15 grid.
// No DOM, no React.
//
// Layout (same as the reference board): a 56-square track, 14 squares per quarter, each quarter
// being seat 0's quarter turned 90 degrees counter-clockwise per seat. Seat 0's stable is the
// top-left 6x6 block, its start square is (col 6, row 0) and its home column runs down column 7.
// Horses and turns go counter-clockwise on screen. Viewing the board from seat v turns everything
// by (1 - v) quarter turns so that the viewer's stable is bottom-left.
import { LUDO_GATE, LUDO_HOME_START, LUDO_QUARTER, LUDO_SEATS, LUDO_TRACK_LENGTH } from '../../../shared/games/ludo/types'

export const GRID = 15
/** Edge length of a stable block in cells. */
export const STABLE_SIZE = 6
/** Number of home steps per seat. */
export const HOME_LEN = 6

export interface Cell {
  col: number
  row: number
}

export interface Point {
  x: number
  y: number
}

const mod4 = (n: number): number => ((n % 4) + 4) % 4

/** Quarter turns (counter-clockwise, 0..3) applied to the seat-0 layout to draw `seat` as seen from `viewSeat`. */
export function viewQuarter(seat: number, viewSeat: number): number {
  return mod4(seat - viewSeat + 1)
}

/** Rotate a cell `quarters` quarter turns counter-clockwise around the board centre. */
export function rotateCell(cell: Cell, quarters: number): Cell {
  let { col, row } = cell
  for (let i = 0; i < mod4(quarters); i++) {
    const next = { col: row, row: GRID - 1 - col }
    col = next.col
    row = next.row
  }
  return { col, row }
}

/** Rotate a point (grid units, cell (c, r) spans c..c+1) `quarters` quarter turns counter-clockwise. */
export function rotatePoint(p: Point, quarters: number): Point {
  let { x, y } = p
  for (let i = 0; i < mod4(quarters); i++) {
    const next = { x: y, y: GRID - x }
    x = next.x
    y = next.y
  }
  return { x, y }
}

export function cellCenter(cell: Cell): Point {
  return { x: cell.col + 0.5, y: cell.row + 0.5 }
}

/** The first quarter of the track, as drawn for seat 0: from its start square to the cell before the next start. */
const QUARTER: ReadonlyArray<Cell> = [
  ...[0, 1, 2, 3, 4, 5, 6].map((row) => ({ col: 6, row })),
  ...[5, 4, 3, 2, 1, 0].map((col) => ({ col, row: 6 })),
  { col: 0, row: 7 },
]

/** Absolute track squares 0..55 in the seat-0-at-top-left orientation. */
const BASE_TRACK: ReadonlyArray<Cell> = Array.from({ length: LUDO_SEATS }, (_, s) => QUARTER.map((c) => rotateCell(c, s))).flat()

/** Home column of seat 0: steps 1..6 run down column 7. */
const BASE_HOME: ReadonlyArray<Cell> = Array.from({ length: HOME_LEN }, (_, k) => ({ col: 7, row: k + 1 }))

/** Stable slot centres of seat 0 (grid units), one per horse. */
const BASE_STABLE_SLOTS: ReadonlyArray<Point> = [
  { x: 2, y: 2 },
  { x: 4, y: 2 },
  { x: 2, y: 4 },
  { x: 4, y: 4 },
]

/** Cell of an absolute track square (0..55) as seen from `viewSeat`. */
export function ringCell(abs: number, viewSeat: number): Cell {
  const idx = ((abs % LUDO_TRACK_LENGTH) + LUDO_TRACK_LENGTH) % LUDO_TRACK_LENGTH
  return rotateCell(BASE_TRACK[idx], 1 - viewSeat)
}

/** Absolute track square of a seat-relative progress 0..55. */
export function ringIndex(seat: number, rel: number): number {
  return (seat * LUDO_QUARTER + rel) % LUDO_TRACK_LENGTH
}

/** Absolute square of a seat's start (local 0) or gate (local 13, the last square before its home column). */
export const startSquare = (seat: number): number => seat * LUDO_QUARTER
export const gateSquare = (seat: number): number => ringIndex(seat, LUDO_GATE)

/** Cell of home step `slot + 1` (slot 0..5) of `seat`. */
export function homeCell(seat: number, slot: number, viewSeat: number): Cell {
  return rotateCell(BASE_HOME[slot], viewQuarter(seat, viewSeat))
}

/**
 * Grid cell of a progress value (track or home column). Returns null for the stable (-1), which
 * has slot points instead (see stableSlot).
 */
export function positionCell(seat: number, pos: number, viewSeat: number): Cell | null {
  if (pos < 0) return null
  if (pos <= LUDO_GATE) return ringCell(ringIndex(seat, pos), viewSeat)
  if (pos < LUDO_HOME_START + HOME_LEN) return homeCell(seat, pos - LUDO_HOME_START, viewSeat)
  return null
}

/** Centre point of horse `horse`'s slot in `seat`'s stable. */
export function stableSlot(seat: number, horse: number, viewSeat: number): Point {
  return rotatePoint(BASE_STABLE_SLOTS[horse % BASE_STABLE_SLOTS.length], viewQuarter(seat, viewSeat))
}

/** Top-left cell and size of a seat's stable block as seen from `viewSeat`. */
export function stableBlock(seat: number, viewSeat: number): { col: number; row: number; size: number } {
  const q = viewQuarter(seat, viewSeat)
  const a = rotateCell({ col: 0, row: 0 }, q)
  const b = rotateCell({ col: STABLE_SIZE - 1, row: STABLE_SIZE - 1 }, q)
  return { col: Math.min(a.col, b.col), row: Math.min(a.row, b.row), size: STABLE_SIZE }
}

/** Drawing point (grid units) of any position, including the stable. */
export function positionPoint(seat: number, pos: number, horse: number, viewSeat: number): Point {
  const cell = positionCell(seat, pos, viewSeat)
  return cell ? cellCenter(cell) : stableSlot(seat, horse, viewSeat)
}

/** Direction (dx, dy in {-1,0,1}) a horse travels when leaving track square `abs`. */
export function ringDirection(abs: number, viewSeat: number): Point {
  const here = ringCell(abs, viewSeat)
  const next = ringCell(abs + 1, viewSeat)
  return { x: Math.sign(next.col - here.col), y: Math.sign(next.row - here.row) }
}

/** Key identifying a physical spot, used to stack horses that share it. */
export function spotKey(seat: number, pos: number, horse: number, viewSeat: number): string {
  const cell = positionCell(seat, pos, viewSeat)
  return cell ? `${cell.col},${cell.row}` : `stable:${seat}:${horse}`
}

/** Centre-block triangle (points) pointing at a seat's home column, as seen from `viewSeat`. */
export function centerTriangle(seat: number, viewSeat: number): string {
  const q = viewQuarter(seat, viewSeat)
  const pts: Point[] = [
    { x: 7, y: 7 },
    { x: 8, y: 7 },
    { x: 7.5, y: 7.5 },
  ].map((p) => rotatePoint(p, q))
  return pts.map((p) => `${p.x},${p.y}`).join(' ')
}
