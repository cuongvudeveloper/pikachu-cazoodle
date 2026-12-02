import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GiphyGif } from '../../src/shared/api'
import { Client, advance, createRoom, newPlayer, resetDb, type Player } from './helpers'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
  await resetDb()
  env.GIPHY_API_KEY = undefined // .dev.vars may define a real key; tests never use it
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  env.GIPHY_API_KEY = undefined
})

const GOOD = 'https://media2.giphy.com/media/abc/200.gif'

function mockGiphy(data: unknown, init: ResponseInit = { status: 200 }) {
  const real = globalThis.fetch
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input, i) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.startsWith('https://api.giphy.com/')) return Promise.resolve(new Response(JSON.stringify({ data }), init))
    return real(input, i)
  })
}

const rendition = (url: string) => ({ url, width: '300', height: '200' })

describe('giphy proxy', () => {
  it('requires login and answers 503 without a key', async () => {
    const p = await newPlayer('gif')
    expect((await p.client.get('/api/giphy')).status).toBe(503)
    expect((await p.client.get('/api/giphy')).body).toEqual({ error: 'giphy_not_configured' })
    expect((await new Client().get('/api/giphy')).status).toBe(401)
  })

  it('maps renditions, filters foreign hosts and picks trending vs search', async () => {
    env.GIPHY_API_KEY = 'test-key'
    const p = await newPlayer('gif')
    const spy = mockGiphy([
      { id: 'a', images: { fixed_height: rendition(GOOD), fixed_height_small: rendition('https://media0.giphy.com/media/abc/100.gif') } },
      { id: 'evil', images: { fixed_height: rendition('https://evil.example/x.gif'), fixed_height_small: rendition(GOOD) } },
      { id: 'http', images: { fixed_height: rendition('http://media.giphy.com/x.gif'), fixed_height_small: rendition(GOOD) } },
      { id: 'lookalike', images: { fixed_height: rendition('https://media.giphy.com.evil.example/x.gif'), fixed_height_small: rendition(GOOD) } },
    ])
    const res = await p.client.get<{ gifs: GiphyGif[] }>('/api/giphy')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('private, max-age=60')
    expect(res.body.gifs).toEqual([{ id: 'a', url: GOOD, preview: 'https://media0.giphy.com/media/abc/100.gif', width: 300, height: 200 }])
    expect(String(spy.mock.calls[0]![0])).toContain('/v1/gifs/trending')

    await p.client.get('/api/giphy?q=%20m%C3%A8o%20&offset=24')
    const u = new URL(String(spy.mock.calls[1]![0]))
    expect(u.pathname).toBe('/v1/gifs/search')
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ api_key: 'test-key', q: 'mèo', limit: '24', offset: '24', rating: 'pg-13', lang: 'vi' })
    expect((await p.client.get('/api/giphy?q=' + 'x'.repeat(51))).body).toEqual({ error: 'invalid_body' })
  })

  it('answers 502 when Giphy fails', async () => {
    env.GIPHY_API_KEY = 'test-key'
    const p = await newPlayer('gif')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockGiphy({}, { status: 500 })
    const res = await p.client.get('/api/giphy')
    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'giphy_error' })
  })
})

describe('gif chat messages', () => {
  async function setup(): Promise<{ p: Player; post: (text: string) => Promise<{ status: number; body: Record<string, unknown> }> }> {
    const p = await newPlayer('gc')
    const room = await createRoom(p, 'pikachu')
    return {
      p,
      post: async (text) => {
        advance(2000)
        return p.client.post(`/api/rooms/${room.id}/chat`, { text })
      },
    }
  }

  it('accepts an allowed Giphy URL', async () => {
    const { post } = await setup()
    const res = await post(`gif:${GOOD}`)
    expect(res.status).toBe(200)
    expect((res.body.message as { text: string }).text).toBe(`gif:${GOOD}`)
  })

  it('rejects every other gif: payload', async () => {
    const { post } = await setup()
    for (const bad of [
      'gif:https://evil.example/x.gif',
      'gif:http://media.giphy.com/x.gif',
      'gif:https://media.giphy.com.evil.example/x.gif',
      'gif:https://user@media.giphy.com/x.gif',
      'gif:javascript:alert(1)',
      'gif:',
      'gif:not a url',
    ]) {
      expect(await post(bad)).toMatchObject({ status: 400, body: { error: 'invalid_body' } })
    }
  })
})

describe('multi-line chat messages', () => {
  it('keeps line breaks, normalises CRLF and caps blank runs; other control chars stay rejected', async () => {
    const p = await newPlayer('ml')
    const room = await createRoom(p, 'pikachu')
    const post = async (text: string) => {
      advance(2000)
      return p.client.post(`/api/rooms/${room.id}/chat`, { text })
    }
    const ok = await post('dòng 1\r\ndòng 2\n\n\n\ndòng 3')
    expect(ok.status).toBe(200)
    expect((ok.body.message as { text: string }).text).toBe('dòng 1\ndòng 2\n\ndòng 3')
    expect(await post('tab\there')).toMatchObject({ status: 400, body: { error: 'invalid_body' } })
    expect(await post('\n\n')).toMatchObject({ status: 400, body: { error: 'invalid_body' } })
  })
})
