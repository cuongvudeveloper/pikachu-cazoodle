import type { Env } from '../env'

/** Default monthly cap: Cloudflare's free Realtime allowance is 1,000 GB egress per month, kept 50 GB short. */
export const TURN_QUOTA_DEFAULT_GB = 950
const GB = 1_000_000_000
/** How long one GraphQL reading serves every Worker (through D1). */
export const TURN_USAGE_REFRESH_MS = 5 * 60_000
/** In-isolate memo so a voice sync (every 1-4 s) rarely reaches D1. */
const MEMO_MS = 30_000

type QuotaEnv = Pick<Env, 'DB' | 'TURN_KEY_ID' | 'TURN_KEY_API_TOKEN' | 'CF_ACCOUNT_ID' | 'CF_ANALYTICS_TOKEN' | 'TURN_QUOTA_GB'>

let memo: { month: string; bytes: number; at: number } | null = null

/** Test hook: forget the in-isolate reading. */
export function resetTurnQuotaMemo(): void {
  memo = null
}

/** UTC month of `now` as 'YYYY-MM', with the first day of that month and of the next ('YYYY-MM-DD'). */
export function utcMonth(now: number): { month: string; from: string; to: string } {
  const d = new Date(now)
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth()
  const month = `${y}-${String(m + 1).padStart(2, '0')}`
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return { month, from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

/** Cap in bytes; TURN_QUOTA_GB overrides the default when it is a positive number. */
export function turnQuotaBytes(env: Pick<Env, 'TURN_QUOTA_GB'>): number {
  const gb = Number(env.TURN_QUOTA_GB)
  return (Number.isFinite(gb) && gb > 0 ? gb : TURN_QUOTA_DEFAULT_GB) * GB
}

/**
 * Account-wide Realtime TURN egress (billed bytes) for the current UTC month, from the GraphQL
 * Analytics API. The free allowance is shared by every TURN key and the SFU, so no key filter.
 */
export async function fetchTurnEgress(env: Pick<Env, 'CF_ACCOUNT_ID' | 'CF_ANALYTICS_TOKEN'>, now: number): Promise<number> {
  const { from, to } = utcMonth(now)
  const query = `query ($account: String!, $from: Date!, $to: Date!) {
    viewer { accounts(filter: { accountTag: $account }) {
      callsTurnUsageAdaptiveGroups(limit: 1, filter: { date_geq: $from, date_leq: $to }) { sum { egressBytes } }
    } }
  }`
  const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { account: env.CF_ACCOUNT_ID, from, to } }),
  })
  if (!res.ok) throw new Error(`GraphQL answered ${res.status}`)
  const body = (await res.json()) as {
    data?: { viewer?: { accounts?: { callsTurnUsageAdaptiveGroups?: { sum?: { egressBytes?: unknown } }[] }[] } } | null
    errors?: { message?: string }[] | null
  }
  if (body.errors?.length) throw new Error(`GraphQL error: ${body.errors[0]?.message ?? 'unknown'}`)
  const account = body.data?.viewer?.accounts?.[0]
  if (!account) throw new Error('GraphQL returned no account')
  const bytes = account.callsTurnUsageAdaptiveGroups?.[0]?.sum?.egressBytes ?? 0
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) throw new Error('GraphQL returned no egressBytes')
  return bytes
}

/**
 * This month's TURN egress, shared through D1: one Worker claims a refresh every TURN_USAGE_REFRESH_MS
 * and the rest read the cached row. A failed refresh keeps the last reading (0 when there is none).
 */
async function monthlyEgress(env: QuotaEnv, now: number): Promise<number> {
  const { month } = utcMonth(now)
  if (memo && memo.month === month && now - memo.at < MEMO_MS) return memo.bytes
  const claimed = await env.DB.prepare(
    `INSERT INTO turn_usage (month, egress_bytes, checked_at) VALUES (?1, 0, ?2)
     ON CONFLICT (month) DO UPDATE SET checked_at = excluded.checked_at WHERE turn_usage.checked_at < ?3
     RETURNING egress_bytes`
  )
    .bind(month, now, now - TURN_USAGE_REFRESH_MS)
    .first<{ egress_bytes: number }>()
  let bytes: number
  if (claimed) {
    try {
      bytes = await fetchTurnEgress(env, now)
      await env.DB.prepare('UPDATE turn_usage SET egress_bytes = ?2 WHERE month = ?1').bind(month, bytes).run()
    } catch (err) {
      console.error('turn usage refresh failed', err instanceof Error ? err.message : err)
      bytes = claimed.egress_bytes
    }
  } else {
    const row = await env.DB.prepare('SELECT egress_bytes FROM turn_usage WHERE month = ?').bind(month).first<{ egress_bytes: number }>()
    bytes = row?.egress_bytes ?? 0
  }
  memo = { month, bytes, at: now }
  return bytes
}

/**
 * True once this month's TURN egress reaches the cap: room voice is then switched off until the next
 * UTC month. Never true without a TURN key (no relay, nothing billed) or without the analytics
 * credentials (CF_ACCOUNT_ID + CF_ANALYTICS_TOKEN), which cannot be measured.
 */
export async function voiceQuotaExceeded(env: QuotaEnv, now: number): Promise<boolean> {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN || !env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_TOKEN) return false
  return (await monthlyEgress(env, now)) >= turnQuotaBytes(env)
}
