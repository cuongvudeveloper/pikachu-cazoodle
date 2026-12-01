/** D1 result helpers. */
export function rowsOf<T>(res: D1Result): T[] {
  return (res.results ?? []) as T[]
}

export function changesOf(res: D1Result): number {
  return res.meta?.changes ?? 0
}

export function placeholders(n: number): string {
  return Array.from({ length: n }, () => '?').join(',')
}

export function parseJsonSafe(json: string | null): unknown {
  if (json === null) return null
  try {
    return JSON.parse(json)
  } catch {
    return null
  }
}
