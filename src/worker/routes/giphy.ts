import { Hono } from 'hono'
import type { GiphyGif, GiphyResponse } from '../../shared/api'
import { isGiphyUrl } from '../../shared/giphy'
import { requireUser } from '../auth/session'
import type { AppEnv } from '../env'
import { fail } from '../http/errors'
import { LIMITS, enforce } from '../services/rateLimit'

export const giphyRoutes = new Hono<AppEnv>()

interface Rendition {
  url?: unknown
  width?: unknown
  height?: unknown
}

function rendition(images: Record<string, Rendition> | undefined, name: string): { url: string; width: number; height: number } | null {
  const r = images?.[name]
  if (!r || typeof r.url !== 'string' || !isGiphyUrl(r.url)) return null
  const width = Number(r.width)
  const height = Number(r.height)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
  return { url: r.url, width, height }
}

function mapGifs(data: unknown): GiphyGif[] {
  if (!Array.isArray(data)) return []
  const out: GiphyGif[] = []
  for (const item of data as Array<{ id?: unknown; images?: Record<string, Rendition> }>) {
    if (typeof item?.id !== 'string') continue
    const full = rendition(item.images, 'fixed_height')
    const small = rendition(item.images, 'fixed_height_small') ?? rendition(item.images, 'fixed_height_downsampled')
    if (full && small) out.push({ id: item.id, url: full.url, preview: small.url, width: full.width, height: full.height })
  }
  return out
}

giphyRoutes.get('/giphy', async (c) => {
  const user = requireUser(c)
  const key = c.env.GIPHY_API_KEY
  if (!key) fail('giphy_not_configured')
  const q = (c.req.query('q') ?? '').trim()
  if (q.length > 50) fail('invalid_body')
  const offsetRaw = Number(c.req.query('offset') ?? 0)
  const offset = Number.isSafeInteger(offsetRaw) && offsetRaw > 0 ? Math.min(offsetRaw, 4999) : 0
  await enforce(c.env.DB, `giphy:${user.id}`, LIMITS.giphy)

  const url = new URL(`https://api.giphy.com/v1/gifs/${q ? 'search' : 'trending'}`)
  url.searchParams.set('api_key', key)
  if (q) url.searchParams.set('q', q)
  url.searchParams.set('limit', '24')
  url.searchParams.set('offset', String(offset))
  url.searchParams.set('rating', 'pg-13')
  if (q) url.searchParams.set('lang', 'vi')

  let data: unknown
  try {
    const res = await fetch(url.toString(), { headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error(`giphy answered ${res.status}`)
    data = ((await res.json()) as { data?: unknown }).data
  } catch (err) {
    console.error('giphy request failed', err instanceof Error ? err.message : err)
    return fail('giphy_error')
  }
  c.header('Cache-Control', 'private, max-age=60')
  return c.json<GiphyResponse>({ gifs: mapGifs(data) })
})
