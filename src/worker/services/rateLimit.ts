import { clearHits, takeHit } from '../db/rateLimits'
import { fail } from '../http/errors'
import { now } from '../clock'

export interface Limit {
  limit: number
  windowMs: number
}

/** Deliberately small: login guessing and a light per-user cap on game actions. */
export const LIMITS = {
  loginUser: { limit: 15, windowMs: 10 * 60_000 },
  giphy: { limit: 30, windowMs: 60_000 },
  action: { limit: 120, windowMs: 60_000 },
  avatar: { limit: 10, windowMs: 10 * 60_000 },
  voiceIce: { limit: 20, windowMs: 10 * 60_000 },
} as const satisfies Record<string, Limit>

/** Records a hit; throws `rate_limited` when the key is over its limit. Old rows are purged now and then. */
export async function enforce(db: D1Database, key: string, limit: Limit): Promise<void> {
  const t = now()
  if (!(await takeHit(db, key, limit.limit, limit.windowMs, t))) fail('rate_limited')
  if (Math.random() < 0.01) {
    await db.prepare('DELETE FROM rate_limits WHERE ts < ?').bind(t - 3_600_000).run()
  }
}

export function clear(db: D1Database, key: string): Promise<void> {
  return clearHits(db, key)
}
