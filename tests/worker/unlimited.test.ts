import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoomListResponse, RoomView } from '../../src/shared/api'
import { resetThrottles } from '../../src/worker/services/roomActions'
import { resetSweepThrottle } from '../../src/worker/services/sweep'
import { advance, createRoom, getRoom, joinRoom, newPlayer, resetDb, startRoom } from './helpers'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
  resetThrottles()
  resetSweepThrottle()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

const MINUTE = 60_000

describe('rooms without a clock', () => {
  it('is offered to games with a natural end, not to Pikachu', async () => {
    const owner = await newPlayer('own')
    const pika = await createRoom(owner, 'pikachu', { durationMinutes: 0 })
    expect(pika.durationMinutes).toBe(10)
    expect((await owner.client.patch(`/api/rooms/${pika.id}/settings`, { durationMinutes: 0 })).body).toEqual({ error: 'invalid_body' })

    const room = await createRoom(owner, 'typhu', { durationMinutes: 0 })
    expect(room.durationMinutes).toBe(0)
    const timed = await owner.client.patch<{ room: RoomView }>(`/api/rooms/${room.id}/settings`, { durationMinutes: 15 })
    expect(timed.body.room.durationMinutes).toBe(15)
    const back = await owner.client.patch<{ room: RoomView }>(`/api/rooms/${room.id}/settings`, { durationMinutes: 0 })
    expect(back.body.room.durationMinutes).toBe(0)
  })

  it('has no end time, keeps playing past any clock and ends once everyone has been gone 10 minutes', async () => {
    const a = await newPlayer('ua')
    const b = await newPlayer('ub')
    const room = await createRoom(a, 'typhu', { durationMinutes: 0 })
    await joinRoom(b, room.id)
    const started = await startRoom(a, room.id)
    expect(started.endsAt).toBeNull()

    // Beyond the longest clock with the players still online (their heartbeats are fresh). One read
    // applies at most one turn timeout, so the game itself goes on.
    advance(31 * MINUTE)
    await env.DB.prepare('UPDATE room_members SET last_seen_at = ? WHERE room_id = ?').bind(Date.now(), room.id).run()
    expect((await getRoom(b, room.id)).status).toBe('playing')

    // Everyone leaves the page: a listing by someone else sweeps the abandoned room.
    const watcher = await newPlayer('uw')
    advance(9 * MINUTE)
    let list = await watcher.client.get<RoomListResponse>('/api/rooms?status=playing')
    expect(list.body.rooms.map((r) => r.id)).toContain(room.id)
    advance(2 * MINUTE)
    resetSweepThrottle()
    list = await watcher.client.get<RoomListResponse>('/api/rooms?status=playing')
    expect(list.body.rooms.map((r) => r.id)).not.toContain(room.id)
    const done = await getRoom(watcher, room.id)
    expect(done.status).toBe('finished')
  })
})
