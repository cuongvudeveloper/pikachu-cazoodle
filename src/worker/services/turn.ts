import type { VoiceIceResponse, VoiceIceServer } from '../../shared/api'
import type { Env } from '../env'

/** Public STUN used when no TURN key is configured or the TURN API fails. */
export const FALLBACK_ICE: VoiceIceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }]
/** Lifetime of the TURN credentials handed to one voice session. */
export const TURN_TTL_S = 24 * 60 * 60

function toServer(raw: unknown): VoiceIceServer | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { urls?: unknown; username?: unknown; credential?: unknown }
  const list = typeof r.urls === 'string' ? [r.urls] : Array.isArray(r.urls) ? r.urls.filter((u): u is string => typeof u === 'string') : []
  // Port 53 is blocked by some browsers and only adds gathering timeouts.
  const urls = list.filter((u) => /^(stun|turns?):/.test(u) && !/:53(\?|$)/.test(u))
  if (urls.length === 0) return null
  const server: VoiceIceServer = { urls }
  if (typeof r.username === 'string' && typeof r.credential === 'string') {
    server.username = r.username
    server.credential = r.credential
  }
  return server
}

/**
 * ICE servers for one voice session: short-lived Cloudflare Realtime TURN credentials when
 * TURN_KEY_ID and TURN_KEY_API_TOKEN are set, otherwise (or on any failure) public STUN only.
 */
export async function voiceIceServers(env: Pick<Env, 'TURN_KEY_ID' | 'TURN_KEY_API_TOKEN'>): Promise<VoiceIceResponse> {
  const id = env.TURN_KEY_ID
  const token = env.TURN_KEY_API_TOKEN
  if (!id || !token) return { iceServers: FALLBACK_ICE, relay: false }
  try {
    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TURN_TTL_S }),
    })
    if (!res.ok) throw new Error(`TURN API answered ${res.status}`)
    const body = (await res.json()) as { iceServers?: unknown }
    // The API returns a list; older keys answered a single object.
    const raw = Array.isArray(body.iceServers) ? body.iceServers : [body.iceServers]
    const servers = raw.map(toServer).filter((s): s is VoiceIceServer => s !== null)
    const relay = servers.some((s) => s.username !== undefined && s.urls.some((u) => u.startsWith('turn')))
    if (!relay) throw new Error('TURN API returned no relay server')
    return { iceServers: servers, relay }
  } catch (err) {
    console.error('turn credentials failed', err instanceof Error ? err.message : err)
    return { iceServers: FALLBACK_ICE, relay: false }
  }
}
