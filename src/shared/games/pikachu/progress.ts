// Pikachu is client-authoritative: the browser plays the board and reports its progress. The
// server never trusts it: the payload is rebuilt field by field, bounded, and checked for
// plausibility. Rules are identical to the original progress.ts; `updatedAt` is epoch ms.
import { PIKACHU_MAX_DIM } from './board'
import type { PikachuSettings } from './settings'

/** Progress writes closer together than this are silently dropped. */
export const PROGRESS_MIN_INTERVAL_MS = 800
/** Progress writes are still accepted this long after the match ended. */
export const PROGRESS_GRACE_MS = 3000
/** Fastest believable level clear, used to cap the level reachable after a given elapsed time. */
export const MIN_SEC_PER_LEVEL = 8
/** Shuffle/hint penalties can push a score below zero; this is the floor accepted. */
export const MIN_SCORE = -100_000
export const MAX_SCORE = 10_000_000

export interface PikachuProgress {
  score: number
  level: number
  /** Shuffle lives left. */
  blood: number
  best?: number
  timeLimit?: number
  timeLeft?: number
  totalPieces: number
  remainPieces: number
  cols: number
  rows: number
  /** Live board; removed by redactProgress before other players see it. */
  mat?: number[][]
  firstSel?: { i: number; j: number } | null
  lastPath?: Array<{ x: number; y: number }> | null
  pathTs?: number
  /** Epoch ms of the write. */
  updatedAt: number
}

function clampNum(v: unknown, min: number, max: number): number | null {
  const n = Number(v)
  if (!Number.isFinite(n)) return null
  return Math.min(max, Math.max(min, Math.trunc(n)))
}

/**
 * Rebuilds a progress object from validated, bounded fields only; null when anything essential is
 * missing or inconsistent. Used for client writes and again for rows read back from storage.
 */
export function sanitizeProgress(input: unknown, updatedAt: number = Date.now()): PikachuProgress | null {
  if (!input || typeof input !== 'object') return null
  const p = input as Record<string, unknown>
  const score = clampNum(p.score, MIN_SCORE, MAX_SCORE)
  const level = clampNum(p.level, 1, 1000)
  const blood = clampNum(p.blood, 0, 1000)
  const totalPieces = clampNum(p.totalPieces, 0, 400)
  const remainPieces = clampNum(p.remainPieces, 0, 400)
  const cols = clampNum(p.cols, 0, PIKACHU_MAX_DIM)
  const rows = clampNum(p.rows, 0, PIKACHU_MAX_DIM)
  if (
    score === null || level === null || blood === null || totalPieces === null ||
    remainPieces === null || cols === null || rows === null
  ) {
    return null
  }
  if (remainPieces > totalPieces || totalPieces > cols * rows) return null

  const out: PikachuProgress = { score, level, blood, totalPieces, remainPieces, cols, rows, updatedAt }
  const best = clampNum(p.best, MIN_SCORE, MAX_SCORE)
  if (best !== null) out.best = best
  const timeLimit = clampNum(p.timeLimit, 0, 86_400)
  if (timeLimit !== null) out.timeLimit = timeLimit
  const timeLeft = clampNum(p.timeLeft, 0, 86_400)
  if (timeLeft !== null) out.timeLeft = timeLeft
  const pathTs = clampNum(p.pathTs, 0, Number.MAX_SAFE_INTEGER)
  if (pathTs !== null) out.pathTs = pathTs

  if (Array.isArray(p.mat) && p.mat.length <= PIKACHU_MAX_DIM) {
    const mat: number[][] = []
    for (const row of p.mat) {
      if (!Array.isArray(row) || row.length > PIKACHU_MAX_DIM) return null
      mat.push(row.map((x) => clampNum(x, -1, 10_000) ?? 0))
    }
    out.mat = mat
  }
  const fs = p.firstSel as { i?: unknown; j?: unknown } | null | undefined
  if (fs && typeof fs === 'object') {
    const i = clampNum(fs.i, 0, PIKACHU_MAX_DIM)
    const j = clampNum(fs.j, 0, PIKACHU_MAX_DIM)
    if (i !== null && j !== null) out.firstSel = { i, j }
  } else if (fs === null) {
    out.firstSel = null
  }
  if (Array.isArray(p.lastPath) && p.lastPath.length <= 30) {
    const path: Array<{ x: number; y: number }> = []
    for (const pt of p.lastPath as Array<{ x?: unknown; y?: unknown }>) {
      const x = clampNum(pt?.x, -1000, 1000)
      const y = clampNum(pt?.y, -1000, 1000)
      if (x === null || y === null) return null
      path.push({ x, y })
    }
    out.lastPath = path
  } else if (p.lastPath === null) {
    out.lastPath = null
  }
  return out
}

/** Rows read back from storage keep their stored timestamp; everything else is re-validated. */
export function parseStoredProgress(raw: unknown): PikachuProgress | null {
  const stamp = (raw as { updatedAt?: unknown } | null)?.updatedAt
  const updatedAt = typeof stamp === 'number' && Number.isFinite(stamp) ? stamp : undefined
  return sanitizeProgress(raw, updatedAt)
}

/** Drops the live board details an opponent could copy; score, level and piece counts stay. */
export function redactProgress(progress: PikachuProgress): PikachuProgress {
  const { mat: _mat, lastPath: _lastPath, firstSel: _firstSel, ...rest } = progress
  return rest
}

/**
 * Pure plausibility check of a progress write against the previous stored one and the time elapsed
 * since the match started. `prev` is null for the first write.
 */
export function checkProgressPlausibility(
  prev: Pick<PikachuProgress, 'level' | 'remainPieces'> | null,
  next: Pick<PikachuProgress, 'level' | 'score' | 'remainPieces'>,
  elapsedMs: number,
  settings: Pick<PikachuSettings, 'pointsPerLevel' | 'timeBonusMax'>
): boolean {
  const perLevel = settings.pointsPerLevel + settings.timeBonusMax
  const maxPointsPerSec = Math.max(60, Math.ceil((60 * perLevel) / 1296))
  const elapsedSec = Math.max(0, elapsedMs / 1000)
  if (next.level < 1) return false
  if (next.level > 1 + Math.floor(elapsedSec / MIN_SEC_PER_LEVEL)) return false
  if (next.score < MIN_SCORE) return false
  if (next.score > (next.level - 1) * perLevel + settings.pointsPerLevel) return false
  if (next.score > maxPointsPerSec * elapsedSec + perLevel) return false
  if (prev) {
    if (next.level < prev.level || next.level > prev.level + 1) return false
    if (next.level === prev.level && next.remainPieces > prev.remainPieces) return false
  }
  return true
}
