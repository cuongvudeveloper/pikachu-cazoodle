import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MatchDetailResponse, RoomView } from '../../src/shared/api'
import { listLegalMoves } from '../../src/shared/games/ludo/engine'
import { parseLudoSettings } from '../../src/shared/games/ludo/settings'
import type { LudoState } from '../../src/shared/games/ludo/types'
import { eloDeltas } from '../../src/worker/services/ratings'
import { advance, createRoom, getRoom, joinRoom, newPlayer, resetDb, startRoom, type Player } from './helpers'
import { resetThrottles } from '../../src/worker/services/roomActions'
import { resetSweepThrottle } from '../../src/worker/services/sweep'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
  resetThrottles()
  resetSweepThrottle()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

async function startTwo(): Promise<{ a: Player; b: Player; room: RoomView }> {
  const a = await newPlayer('la')
  const b = await newPlayer('lb')
  const room = await createRoom(a, 'ludo')
  await joinRoom(b, room.id)
  return { a, b, room: await startRoom(a, room.id) }
}

const stateOf = (room: RoomView): LudoState => room.gameState as LudoState

describe('Ludo flow', () => {
  it('is server-authoritative: out-of-turn, wrong-phase and malformed actions are refused', async () => {
    const { a, b, room } = await startTwo()
    const state = stateOf(room)
    expect(state.phase).toBe('roll')
    const turnName = state.seats[state.turn]!.username
    const [cur, other] = turnName === a.username ? [a, b] : [b, a]
    expect((await other.client.post(`/api/rooms/${room.id}/action`, { type: 'roll' })).body).toEqual({ error: 'not_your_turn' })
    expect((await cur.client.post(`/api/rooms/${room.id}/action`, { type: 'move', horse: 0 })).body).toEqual({ error: 'wrong_phase' })
    expect((await cur.client.post(`/api/rooms/${room.id}/action`, { type: 'roll', dice: 6 })).body).toEqual({ error: 'invalid_action' })
    expect((await cur.client.post(`/api/rooms/${room.id}/action`, { type: 'move', horse: 9 })).body).toEqual({ error: 'invalid_action' })
    expect((await cur.client.post(`/api/rooms/${room.id}/action`, { type: 'fly' })).body).toEqual({ error: 'invalid_action' })
    const spec = await newPlayer('sp')
    await joinRoom(spec, room.id)
    expect((await spec.client.post(`/api/rooms/${room.id}/action`, { type: 'roll' })).body).toEqual({ error: 'not_player' })

    const rolled = await cur.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/action`, { type: 'roll' })
    expect(rolled.status).toBe(200)
    const next = stateOf(rolled.body.room)
    expect(next.moveCount).toBe(1)
    expect(['move', 'roll']).toContain(next.phase)
    // the version moved with the accepted action
    const row = await env.DB.prepare('SELECT state_version FROM rooms WHERE id = ?').bind(room.id).first<{ state_version: number }>()
    expect(row!.state_version).toBe(2)
    // dice values are never taken from the client
    expect(next.dice).toHaveLength(1)
    expect(next.dice[0]!.value).toBeGreaterThanOrEqual(1)
    expect(next.dice[0]!.value).toBeLessThanOrEqual(6)
  })

  it('plays several turns: engine-listed moves are accepted, an illegal one is refused', async () => {
    const { a, b, room } = await startTwo()
    const players = new Map([[a.username, a], [b.username, b]])
    const settings = parseLudoSettings(room.settings)
    let view = room
    let accepted = 0
    for (let i = 0; i < 40 && accepted < 12; i++) {
      const st = stateOf(view)
      const p = players.get(st.seats[st.turn]!.username)!
      let res
      if (st.phase === 'roll') {
        res = await p.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/action`, { type: 'roll' })
      } else {
        const legal = listLegalMoves(st, settings)
        expect(legal.length).toBeGreaterThan(0)
        const illegal = [0, 1, 2, 3].find((h) => !legal.some((m) => m.horse === h))
        if (illegal !== undefined) {
          expect((await p.client.post(`/api/rooms/${room.id}/action`, { type: 'move', horse: illegal })).body).toEqual({ error: 'illegal_move' })
        }
        res = await p.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/action`, { type: 'move', horse: legal[0]!.horse, die: legal[0]!.die })
      }
      expect(res.status).toBe(200)
      view = res.body.room
      accepted++
    }
    expect(stateOf(view).moveCount).toBe(accepted)
    expect(accepted).toBeGreaterThanOrEqual(12)
  })

  it('plays the turn for an idle player when the deadline passes (lazy, on read)', async () => {
    const { a, room } = await startTwo()
    const before = stateOf(room)
    advance(60_000)
    const view = await getRoom(a, room.id)
    expect(stateOf(view).moveCount).toBeGreaterThan(before.moveCount)
    expect(stateOf(view).log.some((e) => e.type === 'pass' && e.reason === 'timeout')).toBe(true)
  })

  it('a forfeit ends a two-player match: winner placed first, Elo +16/-16, recorded once', async () => {
    const { a, b, room } = await startTwo()
    expect((await b.client.post(`/api/rooms/${room.id}/forfeit`)).status).toBe(200)
    const view = await getRoom(a, room.id)
    expect(view.status).toBe('finished')
    expect(view.matchId).not.toBeNull()
    for (let i = 0; i < 3; i++) await getRoom(a, room.id)
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM matches').first<{ n: number }>())!.n).toBe(1)
    const match = (await a.client.get<MatchDetailResponse>(`/api/matches/${view.matchId}`)).body.match
    expect(match.ranked).toBe(true)
    expect(match.participants.map((p) => [p.user.id, p.placement, p.eliminated, p.ratingDelta])).toEqual([
      [a.id, 1, false, 16],
      [b.id, 2, true, -16],
    ])
    const board = await a.client.get<{ metric: string; entries: Array<{ user: { id: number }; rating: number; wins: number }> }>('/api/leaderboard/ludo')
    expect(board.body.metric).toBe('rating')
    expect(board.body.entries.map((e) => [e.user.id, e.rating, e.wins])).toEqual([[a.id, 1016, 1], [b.id, 984, 0]])
    // both players are free again
    expect((await a.client.post('/api/rooms', { gameId: 'ludo', name: 'next', durationMinutes: 10 })).status).toBe(200)
  })

  it('finishes on the clock with standings by progress', async () => {
    const { a, room } = await startTwo()
    advance(10 * 60_000 + 1000)
    const view = await getRoom(a, room.id)
    expect(view.status).toBe('finished')
    expect(view.matchId).not.toBeNull()
    const match = (await a.client.get<MatchDetailResponse>(`/api/matches/${view.matchId}`)).body.match
    expect(match.participants).toHaveLength(2)
    expect(match.participants.map((p) => p.placement).sort()).toEqual([1, 1])
    expect((await a.client.post(`/api/rooms/${room.id}/action`, { type: 'roll' })).status).toBe(409)
  })
})

describe('ratings', () => {
  it('splits Elo pairwise and scales by the number of opponents', () => {
    const two = eloDeltas([{ userId: 1, placement: 1, rating: 1000 }, { userId: 2, placement: 2, rating: 1000 }])
    expect([two.get(1), two.get(2)]).toEqual([16, -16])
    const tie = eloDeltas([{ userId: 1, placement: 1, rating: 1000 }, { userId: 2, placement: 1, rating: 1000 }])
    expect([tie.get(1), tie.get(2)]).toEqual([0, 0])
    const four = eloDeltas([1, 2, 3, 4].map((i) => ({ userId: i, placement: i, rating: 1000 })))
    expect([...four.values()].reduce((s, v) => s + v, 0)).toBeLessThanOrEqual(2)
    expect(four.get(1)!).toBeGreaterThan(0)
    expect(four.get(4)!).toBeLessThan(0)
    expect(eloDeltas([{ userId: 1, placement: 1, rating: 1000 }]).get(1)).toBe(0)
  })
})
