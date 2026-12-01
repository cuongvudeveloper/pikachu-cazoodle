import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../src/web/lib/api'
import { ApiRequestError, errorMessage, messageForCode } from '../../src/web/lib/errors'
import type { ApiErrorCode } from '../../src/shared/api'

afterEach(() => vi.unstubAllGlobals())

function stubFetch(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}

describe('error mapping', () => {
  it('maps every API code to non-empty Vietnamese text', () => {
    const codes: ApiErrorCode[] = ['invalid_credentials', 'username_taken', 'room_full', 'locked_in_match', 'min_players', 'rate_limited', 'internal']
    for (const c of codes) expect(messageForCode(c).length).toBeGreaterThan(5)
    expect(messageForCode('locked_in_match')).toMatch(/trận đấu/)
  })

  it('maps thrown values', () => {
    expect(errorMessage(new ApiRequestError('room_password', 403))).toBe('Mật khẩu phòng không đúng.')
    expect(errorMessage(new Error('boom'))).toBe(messageForCode('unknown'))
  })
})

describe('api client', () => {
  it('throws ApiRequestError carrying the server code', async () => {
    stubFetch(async () => new Response(JSON.stringify({ error: 'room_full' }), { status: 409 }))
    await expect(api.join(1)).rejects.toMatchObject({ name: 'ApiRequestError', code: 'room_full', status: 409 })
  })

  it('reports network failures as code "network"', async () => {
    stubFetch(async () => {
      throw new TypeError('failed')
    })
    await expect(api.rooms()).rejects.toMatchObject({ code: 'network' })
  })

  it('falls back to internal for non-JSON 5xx', async () => {
    stubFetch(async () => new Response('<html>', { status: 502 }))
    await expect(api.games()).rejects.toMatchObject({ code: 'internal' })
  })

  it('sends same-origin credentials, JSON body for POST and query strings for GET', async () => {
    const fetchFn = stubFetch(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))
    await api.leave(5)
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('/api/rooms/5/leave')
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('same-origin')
    expect(init.body).toBe('{}')

    await api.rooms({ game: 'ludo', status: 'open' })
    expect(fetchFn.mock.calls[1][0]).toBe('/api/rooms?game=ludo&status=open')
    expect(fetchFn.mock.calls[1][1].body).toBeUndefined()

    await api.chat(3, 12)
    expect(fetchFn.mock.calls[2][0]).toBe('/api/rooms/3/chat?after=12')
  })
})
