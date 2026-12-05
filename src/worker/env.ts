import type { Context } from 'hono'

/** Worker bindings (see wrangler.jsonc). */
export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  /** HMAC key for session cookies (min 16 chars). Secret: .dev.vars locally, `wrangler secret put` in production. */
  SESSION_SECRET: string
  /** Optional GIPHY API key; the GIF picker answers 503 `giphy_not_configured` without it. */
  GIPHY_API_KEY?: string
  /** Optional Cloudflare Realtime TURN key (id + API token); without them voice uses public STUN only. */
  TURN_KEY_ID?: string
  TURN_KEY_API_TOKEN?: string
}

/** The authenticated caller, resolved from the session cookie. */
export interface AuthUser {
  id: number
  username: string
  displayName: string
  avatarColor: string
  avatarUrl: string | null
  bio: string
  createdAt: number
}

export interface AppVariables {
  user: AuthUser | null
  /** SHA-256 of the session token of this request; null for anonymous callers. */
  sessionHash: string | null
  ip: string
}

export type AppEnv = { Bindings: Env; Variables: AppVariables }
export type AppContext = Context<AppEnv>
