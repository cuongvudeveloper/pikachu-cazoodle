/**
 * Atomically records one hit for `key` unless `limit` hits already happened within `windowMs`.
 * Returns true when the hit is allowed. Call BEFORE the guarded work so bursts cannot slip through.
 */
export async function takeHit(
  db: D1Database,
  key: string,
  limit: number,
  windowMs: number,
  now: number
): Promise<boolean> {
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, ts)
       SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM rate_limits WHERE key = ?1 AND ts > ?3) < ?4
       RETURNING ts`
    )
    .bind(key, now, now - windowMs, limit)
    .first<{ ts: number }>()
  return row !== null
}

/** Number of hits for `key` inside the window (no write). */
export async function countHits(db: D1Database, key: string, windowMs: number, now: number): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM rate_limits WHERE key = ? AND ts > ?')
    .bind(key, now - windowMs)
    .first<{ n: number }>()
  return row?.n ?? 0
}

export async function clearHits(db: D1Database, key: string): Promise<void> {
  await db.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run()
}

export async function purgeHits(db: D1Database, olderThan: number): Promise<void> {
  await db.prepare('DELETE FROM rate_limits WHERE ts < ?').bind(olderThan).run()
}
