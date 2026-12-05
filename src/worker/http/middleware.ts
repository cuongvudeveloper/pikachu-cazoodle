import type { MiddlewareHandler } from 'hono'
import { fail } from './errors'
import { MAX_BODY_BYTES } from './validation'
import type { AppEnv } from '../env'

export function isHttps(url: string): boolean {
  return new URL(url).protocol === 'https:'
}

// The SPA is a Vite build: bundled scripts and CSS from the same origin, inline styles for
// component libraries, data: images, same-origin media (sounds) and API calls, plus the
// Cloudflare Web Analytics beacon that Cloudflare injects into the HTML at the edge.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://media.giphy.com https://*.giphy.com",
  "media-src 'self'",
  "connect-src 'self' https://cloudflareinsights.com",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

/** Security headers on every response; API answers are never cached. */
export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  // Responses coming from ASSETS.fetch have immutable headers: clone before editing.
  c.res = new Response(c.res.body, c.res)
  const h = c.res.headers
  h.set('X-Content-Type-Options', 'nosniff')
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  h.set('X-Frame-Options', 'DENY')
  h.set('Content-Security-Policy', CONTENT_SECURITY_POLICY)
  h.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()')
  h.set('Cross-Origin-Opener-Policy', 'same-origin')
  if (new URL(c.req.url).pathname.startsWith('/api/') && !h.has('Cache-Control')) h.set('Cache-Control', 'no-store')
  if (isHttps(c.req.url)) h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * CSRF guard: a state-changing request must come from this origin. `Origin` wins when present;
 * otherwise `Sec-Fetch-Site: same-origin` is required (browsers always send one of the two).
 */
export const csrfGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!SAFE_METHODS.has(c.req.method)) {
    const origin = c.req.header('Origin')
    const site = c.req.header('Sec-Fetch-Site')
    const sameOrigin = origin ? origin === new URL(c.req.url).origin : site === 'same-origin'
    if (!sameOrigin) fail('csrf')
  }
  await next()
}

/** Rejects oversized bodies early from Content-Length (readers enforce the cap on the real bytes). */
export const bodyLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!SAFE_METHODS.has(c.req.method)) {
    const declared = Number(c.req.header('content-length'))
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) fail('payload_too_large')
  }
  await next()
}
