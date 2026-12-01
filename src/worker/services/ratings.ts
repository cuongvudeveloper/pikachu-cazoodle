// Multiplayer Elo: every pair of participants is a duel decided by placement.
export const ELO_K = 32

export interface RatingEntry {
  userId: number
  placement: number
  rating: number
}

/**
 * Rating change per user. Each pair contributes K / (n - 1) * (score - expected), so the total
 * swing of a match does not grow with the number of players. Ties (equal placement) score 0.5.
 * Fewer than two participants means no change.
 */
export function eloDeltas(entries: readonly RatingEntry[]): Map<number, number> {
  const out = new Map<number, number>()
  const n = entries.length
  for (const a of entries) {
    if (n < 2) {
      out.set(a.userId, 0)
      continue
    }
    let sum = 0
    for (const b of entries) {
      if (a === b) continue
      const actual = a.placement < b.placement ? 1 : a.placement === b.placement ? 0.5 : 0
      const expected = 1 / (1 + 10 ** ((b.rating - a.rating) / 400))
      sum += actual - expected
    }
    out.set(a.userId, Math.round((ELO_K / (n - 1)) * sum))
  }
  return out
}
