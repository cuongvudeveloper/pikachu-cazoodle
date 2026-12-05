import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MatchDetailResponse, RoomView } from '../../src/shared/api'
import { actorOf } from '../../src/shared/games/typhu/engine'
import type { TyphuState } from '../../src/shared/games/typhu/types'
import { resetThrottles } from '../../src/worker/services/roomActions'
import { resetSweepThrottle } from '../../src/worker/services/sweep'
import { advance, createRoom, getRoom, joinRoom, newPlayer, resetDb, startRoom, type Player } from './helpers'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
  resetThrottles()
  resetSweepThrottle()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

async function startTwo(): Promise<{ a: Player; b: Player; room: RoomView }> {
  const a = await newPlayer('ta')
  const b = await newPlayer('tb')
  const room = await createRoom(a, 'typhu')
  await joinRoom(b, room.id)
  return { a, b, room: await startRoom(a, room.id) }
}

const stateOf = (room: RoomView): TyphuState => room.gameState as TyphuState

describe('Cờ tỷ phú flow', () => {
  it('is server-authoritative: out-of-turn, wrong-phase and malformed actions are refused', async () => {
    const { a, b, room } = await startTwo()
    const state = stateOf(room)
    expect(state.players.map((p) => p.cash)).toEqual([1500, 1500])
    const [cur, other] = actorOf(state) === a.username ? [a, b] : [b, a]
    const url = `/api/rooms/${room.id}/action`
    expect((await other.client.post(url, { type: 'roll' })).body).toEqual({ error: 'not_your_turn' })
    expect((await cur.client.post(url, { type: 'end' })).body).toEqual({ error: 'wrong_phase' })
    expect((await cur.client.post(url, { type: 'roll', dice: [6, 6] })).body).toEqual({ error: 'invalid_action' })
    expect((await cur.client.post(url, { type: 'buy', square: 39 })).body).toEqual({ error: 'invalid_action' })
    expect((await cur.client.post(url, { type: 'build', square: 1 })).body).toEqual({ error: 'illegal_move' })

    const rolled = await cur.client.post<{ room: RoomView }>(url, { type: 'roll' })
    expect(rolled.status).toBe(200)
    const next = stateOf(rolled.body.room)
    expect(next.moveCount).toBe(1)
    expect(next.dice).not.toBeNull()
    expect(next.players.find((p) => p.username === cur.username)!.position).not.toBe(0)
  })

  it("plays an idle player's action when the deadline passes (lazy, on read)", async () => {
    const { a, room } = await startTwo()
    advance(61_000)
    const view = await getRoom(a, room.id)
    expect(stateOf(view).moveCount).toBeGreaterThan(stateOf(room).moveCount)
    expect(stateOf(view).log.some((e) => e.type === 'timeout')).toBe(true)
  })

  it('a forfeit makes the leaver bankrupt and records the match once', async () => {
    const { a, b, room } = await startTwo()
    expect((await b.client.post(`/api/rooms/${room.id}/forfeit`)).status).toBe(200)
    const view = await getRoom(a, room.id)
    expect(view.status).toBe('finished')
    expect(stateOf(view).winner).toBe(a.username)
    for (let i = 0; i < 3; i++) await getRoom(a, room.id)
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM matches').first<{ n: number }>())!.n).toBe(1)
    const match = (await a.client.get<MatchDetailResponse>(`/api/matches/${view.matchId}`)).body.match
    expect(match.ranked).toBe(true)
    expect(match.participants.map((p) => [p.user.id, p.placement, p.eliminated])).toEqual([
      [a.id, 1, false],
      [b.id, 2, true],
    ])
  })

  it('finishes on the clock and ranks by net worth', async () => {
    const { a, room } = await startTwo()
    advance(10 * 60_000 + 1000)
    const view = await getRoom(a, room.id)
    expect(view.status).toBe('finished')
    const match = (await a.client.get<MatchDetailResponse>(`/api/matches/${view.matchId}`)).body.match
    expect(match.participants).toHaveLength(2)
    expect((await a.client.post(`/api/rooms/${room.id}/action`, { type: 'roll' })).status).toBe(409)
  })
})
