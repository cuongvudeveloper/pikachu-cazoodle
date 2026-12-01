// Pikachu standings rule (single source of truth):
//  - ordered by score (desc), then level (desc), then username (asc);
//  - equal score AND level share a rank (competition ranking: 1, 1, 3);
//  - eliminated contestants are ranked by the same rule (their last stored progress counts).

interface Rankable {
  username: string
  progress: { score?: number; level?: number } | null
}

function scoreOf(m: Rankable): number {
  return m.progress?.score ?? 0
}

function levelOf(m: Rankable): number {
  return m.progress?.level ?? 1
}

function compare(a: Rankable, b: Rankable): number {
  if (scoreOf(a) !== scoreOf(b)) return scoreOf(b) - scoreOf(a)
  if (levelOf(a) !== levelOf(b)) return levelOf(b) - levelOf(a)
  return a.username < b.username ? -1 : a.username > b.username ? 1 : 0
}

/** Sorts contestants (without mutating the input) and assigns competition ranks. */
export function rankPikachu<T extends Rankable>(list: readonly T[]): Array<{ item: T; rank: number }> {
  const sorted = [...list].sort(compare)
  const out: Array<{ item: T; rank: number }> = []
  sorted.forEach((item, idx) => {
    const prev = out[idx - 1]
    const tied = prev && scoreOf(prev.item) === scoreOf(item) && levelOf(prev.item) === levelOf(item)
    out.push({ item, rank: tied ? prev.rank : idx + 1 })
  })
  return out
}
