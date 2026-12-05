import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VoiceIceResponse, VoiceSyncResponse } from '../../src/shared/api'
import { FALLBACK_ICE, voiceIceServers } from '../../src/worker/services/turn'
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
