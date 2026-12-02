// Display helpers turning engine moves into what the boards draw and send (the server stays
// authoritative: it re-validates every action).
import { homeStep } from '../../../shared/games/ludo/engine'
import type { LudoAction, LudoMove } from '../../../shared/games/ludo/types'
import { LUDO_HOME_START, LUDO_STABLE } from '../../../shared/games/ludo/types'
import { positionCell, type Cell } from './geometry'

/** Generic move option shared by the 2D and 3D boards. */
export interface BoardMove {
  key: string
  horse: number
  targetCell: Cell | null
  label: string
  capture: boolean
  move: LudoMove
}

export const moveKey = (m: LudoMove): string => `${m.horse}:${m.die}:${m.dir}`

/** Short label drawn next to a target square. */
export function moveLabel(m: LudoMove): string {
  const base = m.from === LUDO_STABLE ? 'Ra' : m.dir < 0 ? `↶${m.value}` : m.to >= LUDO_HOME_START ? `Bậc ${homeStep(m.to)}` : `+${m.value}`
  return m.capture.length > 0 ? `Đá! ${base}` : base
}

export function toBoardMoves(moves: LudoMove[], seatNo: number, viewSeat: number): BoardMove[] {
  return moves.map((move) => ({
    key: moveKey(move),
    horse: move.horse,
    targetCell: positionCell(seatNo, move.to, viewSeat),
    label: moveLabel(move),
    capture: move.capture.length > 0,
    move,
  }))
}

/** The voluntary pass action (only accepted when the room allows it). */
export const PASS_ACTION: LudoAction = { type: 'pass' }

export function actionOf(m: LudoMove): LudoAction {
  return m.dir < 0 ? { type: 'move', horse: m.horse, die: m.die, dir: -1 } : { type: 'move', horse: m.horse, die: m.die }
}
