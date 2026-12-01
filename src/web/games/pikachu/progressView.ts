// Defensive reader for `RoomMember.progress` (declared `unknown`): what the spectator cards and the
// standings cell may show. Never throws; anything malformed becomes null / a safe default.
import type { Point } from '../../../shared/games/pikachu/engine'
import type { Cell } from './boardView'

export interface ProgressSummary {
  score: number
  level: number
  blood: number
  timeLimit: number
  timeLeft: number
  totalPieces: number
  remainPieces: number
  cols: number
  rows: number
  mat: number[][] | null
  firstSel: Cell | null
  lastPath: Point[] | null
  pathTs: number
}

function num(o: Record<string, unknown>, key: string, fallback = 0): number {
  const v = o[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function readMat(raw: unknown, cols: number, rows: number): number[][] | null {
  if (!Array.isArray(raw) || cols < 1 || rows < 1 || raw.length !== cols + 2) return null
  const mat: number[][] = []
  for (const col of raw) {
    if (!Array.isArray(col) || col.length !== rows + 2) return null
    mat.push(col.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)))
  }
  return mat
}

export function readProgress(raw: unknown): ProgressSummary | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Record<string, unknown>
  if (typeof o.score !== 'number' || !Number.isFinite(o.score)) return null
  const cols = num(o, 'cols')
  const rows = num(o, 'rows')

  let firstSel: Cell | null = null
  const fs = o.firstSel
  if (typeof fs === 'object' && fs !== null) {
    const i = (fs as Record<string, unknown>).i
    const j = (fs as Record<string, unknown>).j
    if (typeof i === 'number' && typeof j === 'number') firstSel = { i, j }
  }

  let lastPath: Point[] | null = null
  if (Array.isArray(o.lastPath)) {
    const pts: Point[] = []
    for (const p of o.lastPath) {
      const x = (p as Record<string, unknown> | null)?.x
      const y = (p as Record<string, unknown> | null)?.y
      if (typeof x !== 'number' || typeof y !== 'number') {
        pts.length = 0
        break
      }
      pts.push({ x, y })
    }
    lastPath = pts.length >= 2 ? pts : null
  }

  return {
    score: o.score,
    level: Math.max(1, num(o, 'level', 1)),
    blood: num(o, 'blood'),
    timeLimit: num(o, 'timeLimit'),
    timeLeft: num(o, 'timeLeft'),
    totalPieces: num(o, 'totalPieces'),
    remainPieces: num(o, 'remainPieces'),
    cols,
    rows,
    mat: readMat(o.mat, cols, rows),
    firstSel,
    lastPath,
    pathTs: num(o, 'pathTs'),
  }
}
