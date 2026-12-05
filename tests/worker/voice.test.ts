import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VoiceIceResponse, VoiceSyncResponse } from '../../src/shared/api'
import { FALLBACK_ICE, voiceIceServers } from '../../src/worker/services/turn'
import { TURN_USAGE_REFRESH_MS, resetTurnQuotaMemo, turnQuotaBytes, utcMonth, voiceQuotaExceeded } from '../../src/worker/services/turnQuota'
import { Client, advance, createRoom, joinRoom, newPlayer, resetDb, type Player } from './helpers'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
  await resetDb()
})
afterEach(() => {
  vi.useRealTimers()
})

function sync(p: Player, roomId: number, body: Partial<{ micOn: boolean; after: number; signals: unknown[] }> = {}) {
  return p.client.post<VoiceSyncResponse>(`/api/rooms/${roomId}/voice/sync`, { micOn: true, after: 0, signals: [], ...body })
}

async function pair(): Promise<{ a: Player; b: Player; roomId: number }> {
  const a = await newPlayer('va')
  const b = await newPlayer('vb')
  const room = await createRoom(a, 'pikachu')
  await joinRoom(b, room.id)
  return { a, b, roomId: room.id }
}

describe('room voice', () => {
  it('lists active participants with their mic state', async () => {
    const { a, b, roomId } = await pair()
    const first = await sync(a, roomId)
    expect(first.status).toBe(200)
    expect(first.body.participants).toEqual([{ userId: a.id, joinedAt: Date.now(), micOn: true }])
    advance(1000)
    const second = await sync(b, roomId, { micOn: false })
    expect(second.body.participants.map((p) => [p.userId, p.micOn])).toEqual([
      [a.id, true],
      [b.id, false],
    ])
  })

  it('relays an offer once and drops it after acknowledgement', async () => {
    const { a, b, roomId } = await pair()
    await sync(a, roomId)
    await sync(b, roomId)
    const sent = await sync(a, roomId, { signals: [{ to: b.id, kind: 'offer', sdp: 'v=0 offer', ref: 'u1' }] })
    expect(sent.status).toBe(200)
    const got = await sync(b, roomId)
    expect(got.body.signals).toEqual([{ id: expect.any(Number), from: a.id, kind: 'offer', sdp: 'v=0 offer', ref: 'u1' }])
    const id = got.body.signals[0]!.id
    expect((await sync(b, roomId, { after: id })).body.signals).toEqual([])
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM voice_signals').first<{ n: number }>()
    expect(left?.n).toBe(0)
  })

  it('does not deliver to someone who has not joined voice or has gone stale', async () => {
    const { a, b, roomId } = await pair()
    await sync(a, roomId, { signals: [{ to: b.id, kind: 'offer', sdp: 'x', ref: '' }] })
    expect((await sync(b, roomId)).body.signals).toEqual([])
    advance(25_000)
    const res = await sync(a, roomId)
    expect(res.body.participants.map((p) => p.userId)).toEqual([a.id])
  })

  it('gives a stale participant a new joinedAt on return', async () => {
    const { a, roomId } = await pair()
    const t0 = (await sync(a, roomId)).body.participants[0]!.joinedAt
    advance(5000)
    expect((await sync(a, roomId)).body.participants[0]!.joinedAt).toBe(t0)
    advance(30_000)
    expect((await sync(a, roomId)).body.participants[0]!.joinedAt).toBe(Date.now())
  })

  it('refuses non-members and guests, and leave removes the caller', async () => {
    const { a, b, roomId } = await pair()
    const outsider = await newPlayer('vo')
    expect((await sync(outsider, roomId)).body).toEqual({ error: 'not_member' })
    expect((await sync(outsider, 999_999)).body).toEqual({ error: 'not_found' })
    expect((await new Client().post(`/api/rooms/${roomId}/voice/sync`, { micOn: true, after: 0, signals: [] })).status).toBe(401)

    await sync(a, roomId)
    await sync(b, roomId)
    expect((await b.client.post(`/api/rooms/${roomId}/voice/leave`)).body).toEqual({ ok: true })
    expect((await sync(a, roomId)).body.participants.map((p) => p.userId)).toEqual([a.id])
  })

  it('drops a member who left the room and closes voice in a finished room', async () => {
    const { a, b, roomId } = await pair()
    await sync(a, roomId)
    await sync(b, roomId)
    await b.client.post(`/api/rooms/${roomId}/leave`)
    expect((await sync(a, roomId)).body.participants.map((p) => p.userId)).toEqual([a.id])
    expect((await sync(b, roomId)).body).toEqual({ error: 'not_member' })

    await env.DB.prepare("UPDATE rooms SET status = 'finished', started_at = ?1, ended_at = ?1 WHERE id = ?2").bind(Date.now(), roomId).run()
    const res = await sync(a, roomId)
    expect(res.status).toBe(410)
    expect(res.body).toEqual({ error: 'room_finished' })
  })

  it('validates the body', async () => {
    const { a, b, roomId } = await pair()
    const bad = [
      { micOn: 'yes', after: 0, signals: [] },
      { micOn: true, after: -1, signals: [] },
      { micOn: true, after: 0, signals: [{ to: b.id, kind: 'ice', sdp: 'x' }] },
      { micOn: true, after: 0, signals: [{ to: b.id, kind: 'offer', sdp: 'x'.repeat(12_001) }] },
      { micOn: true, after: 0, signals: Array.from({ length: 5 }, () => ({ to: b.id, kind: 'offer', sdp: 'x', ref: '' })) },
    ]
    for (const body of bad) expect((await a.client.post(`/api/rooms/${roomId}/voice/sync`, body)).status).toBe(400)
  })
})

describe('room voice sessions', () => {
  it('starts a new joinedAt for a fresh client session even while the old row is fresh', async () => {
    const { a, roomId } = await pair()
    const t0 = (await sync(a, roomId)).body.participants[0]!.joinedAt
    advance(2000)
    expect((await sync(a, roomId)).body.participants[0]!.joinedAt).toBe(t0)
    advance(2000)
    expect((await a.client.post<VoiceSyncResponse>(`/api/rooms/${roomId}/voice/sync`, { micOn: true, fresh: true, after: 0, signals: [] })).body.participants[0]!.joinedAt).toBe(Date.now())
  })

  it('does not relay to a participant who already left the room', async () => {
    const { a, b, roomId } = await pair()
    await sync(a, roomId)
    await sync(b, roomId)
    await b.client.post(`/api/rooms/${roomId}/leave`)
    await sync(a, roomId, { signals: [{ to: b.id, kind: 'offer', sdp: 'x', ref: 'r' }] })
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM voice_signals').first<{ n: number }>()
    expect(n?.n).toBe(0)
  })

  it('hands members STUN servers when no TURN key is configured, and refuses outsiders', async () => {
    const { a, roomId } = await pair()
    const res = await a.client.get<VoiceIceResponse>(`/api/rooms/${roomId}/voice/ice`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ iceServers: FALLBACK_ICE, relay: false })
    const outsider = await newPlayer('vi')
    expect((await outsider.client.get(`/api/rooms/${roomId}/voice/ice`)).body).toEqual({ error: 'not_member' })
    expect((await new Client().get(`/api/rooms/${roomId}/voice/ice`)).status).toBe(401)
  })
})

describe('TURN credentials', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns the relay servers without port 53 urls', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        iceServers: [
          { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] },
          { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'u', credential: 'c' },
        ],
      })
    )
    vi.stubGlobal('fetch', fetchMock)
    const res = await voiceIceServers({ TURN_KEY_ID: 'key', TURN_KEY_API_TOKEN: 'tok' })
    expect(res).toEqual({
      relay: true,
      iceServers: [
        { urls: ['stun:stun.cloudflare.com:3478'] },
        { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'u', credential: 'c' },
      ],
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://rtc.live.cloudflare.com/v1/turn/keys/key/credentials/generate-ice-servers',
      expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer tok' }) })
    )
  })

  it('falls back to STUN when the TURN API fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 401 })))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await voiceIceServers({ TURN_KEY_ID: 'key', TURN_KEY_API_TOKEN: 'bad' })).toEqual({ iceServers: FALLBACK_ICE, relay: false })
  })
})

describe('TURN monthly cap', () => {
  const quotaEnv = (over: Partial<Record<'TURN_QUOTA_GB' | 'CF_ACCOUNT_ID', string>> = {}) => ({
    DB: env.DB,
    TURN_KEY_ID: 'key',
    TURN_KEY_API_TOKEN: 'tok',
    CF_ACCOUNT_ID: 'acct',
    CF_ANALYTICS_TOKEN: 'analytics',
    ...over,
  })
  const usage = (egressBytes: number) =>
    vi.fn(async () => Response.json({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: [{ sum: { egressBytes } }] }] } }, errors: null }))

  beforeEach(() => {
    resetTurnQuotaMemo()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    resetTurnQuotaMemo()
  })

  it('defaults to 950 GB and accepts an override', () => {
    expect(turnQuotaBytes({})).toBe(950e9)
    expect(turnQuotaBytes({ TURN_QUOTA_GB: '10' })).toBe(10e9)
    expect(turnQuotaBytes({ TURN_QUOTA_GB: 'abc' })).toBe(950e9)
  })

  it('covers the whole UTC month', () => {
    expect(utcMonth(Date.parse('2026-02-14T23:00:00Z'))).toEqual({ month: '2026-02', from: '2026-02-01', to: '2026-02-28' })
    expect(utcMonth(Date.parse('2026-12-31T23:59:59Z'))).toEqual({ month: '2026-12', from: '2026-12-01', to: '2026-12-31' })
  })

  it('stays open without the analytics credentials and never calls the API', async () => {
    const fetchMock = usage(2000e9)
    vi.stubGlobal('fetch', fetchMock)
    expect(await voiceQuotaExceeded(quotaEnv({ CF_ACCOUNT_ID: '' }), Date.now())).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('closes voice at the cap, sharing one reading through D1', async () => {
    const fetchMock = usage(950e9)
    vi.stubGlobal('fetch', fetchMock)
    const t = Date.now()
    expect(await voiceQuotaExceeded(quotaEnv(), t)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(call[0]).toBe('https://api.cloudflare.com/client/v4/graphql')
    expect(JSON.parse(call[1].body as string).variables).toEqual({ account: 'acct', from: '2026-12-01', to: '2026-12-31' })
    // Another isolate within the refresh window reads D1 instead of the API.
    resetTurnQuotaMemo()
    expect(await voiceQuotaExceeded(quotaEnv(), t + 60_000)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // A higher cap reopens it with the same reading.
    resetTurnQuotaMemo()
    expect(await voiceQuotaExceeded(quotaEnv({ TURN_QUOTA_GB: '1000' }), t + 60_000)).toBe(false)
  })

  it('keeps the last reading when a refresh fails', async () => {
    vi.stubGlobal('fetch', usage(960e9))
    const t = Date.now()
    expect(await voiceQuotaExceeded(quotaEnv(), t)).toBe(true)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 })))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    resetTurnQuotaMemo()
    expect(await voiceQuotaExceeded(quotaEnv(), t + TURN_USAGE_REFRESH_MS + 1)).toBe(true)
  })

  it('refuses ICE and sync with voice_quota_exceeded once over the cap', async () => {
    const { a, roomId } = await pair()
    expect((await sync(a, roomId)).status).toBe(200)
    const cfg = env as unknown as Record<string, string | undefined>
    const saved = { ...cfg }
    Object.assign(cfg, { TURN_KEY_ID: 'key', TURN_KEY_API_TOKEN: 'tok', CF_ACCOUNT_ID: 'acct', CF_ANALYTICS_TOKEN: 'analytics' })
    vi.stubGlobal('fetch', usage(951e9))
    try {
      const ice = await a.client.get(`/api/rooms/${roomId}/voice/ice`)
      expect(ice.status).toBe(503)
      expect(ice.body).toEqual({ error: 'voice_quota_exceeded' })
      const res = await sync(a, roomId)
      expect(res.body).toEqual({ error: 'voice_quota_exceeded' })
      const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM voice_participants WHERE room_id = ?').bind(roomId).first<{ n: number }>()
      expect(left?.n).toBe(0)
    } finally {
      Object.assign(cfg, saved)
    }
  })
})
