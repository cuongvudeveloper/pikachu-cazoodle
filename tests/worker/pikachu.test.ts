import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EnterResponse, LeaderboardResponse, MatchDetailResponse, RoomView } from '../../src/shared/api'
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

function progress(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { score: 100, level: 1, blood: 10, totalPieces: 144, remainPieces: 100, cols: 16, rows: 9, ...over }
}

async function startTwo(): Promise<{ a: Player; b: Player; room: RoomView }> {
  const a = await newPlayer('pa')
  const b = await newPlayer('pb')
  const room = await createRoom(a, 'pikachu')
  await joinRoom(b, room.id)
  return { a, b, room: await startRoom(a, room.id) }
}

describe('Pikachu match flow', () => {
  it('hands out the boards on first entry only, and a reload eliminates', async () => {
    const { a, b, room } = await startTwo()
    expect(room.members.every((m) => m.state === 'ready')).toBe(true)
    const enter = await a.client.post<EnterResponse>(`/api/rooms/${room.id}/enter`)
    expect(enter.status).toBe(200)
    const boards = enter.body.boards as number[][][]
    expect(boards).toHaveLength(10)
    expect(boards[0]!.length).toBeGreaterThan(0)
    expect(enter.body.endsAt).toBe(enter.body.startedAt + 10 * 60_000)

    // double navigation within 5 s and before any progress is idempotent
    expect((await a.client.post(`/api/rooms/${room.id}/enter`)).status).toBe(200)
    expect((await b.client.post(`/api/rooms/${room.id}/enter`)).status).toBe(200)
    advance(6000)
    const again = await b.client.post(`/api/rooms/${room.id}/enter`)
    expect(again.body).toEqual({ error: 'eliminated' })
    const view = await getRoom(a, room.id)
    expect(view.members.find((m) => m.user.id === b.id)?.state).toBe('eliminated')
    expect(view.members.find((m) => m.user.id === a.id)?.state).toBe('playing')
    // an eliminated contestant is no longer locked
    expect((await b.client.get<{ locked: boolean }>('/api/me/room')).body.locked).toBe(false)
  })

  it('eliminates contestants who never entered or went silent', async () => {
    const { a, b, room } = await startTwo()
    await a.client.post(`/api/rooms/${room.id}/enter`)
    advance(95_000)
    await a.client.post(`/api/rooms/${room.id}/sync`) // a is alive; b never entered (<120 s) and a was just touched
    advance(30_000)
    const view = await getRoom(a, room.id)
    expect(view.members.find((m) => m.user.id === b.id)?.state).toBe('eliminated') // never entered in 120 s
    expect(view.members.find((m) => m.user.id === a.id)?.state).toBe('playing')
    advance(61_000) // 91 s without any heartbeat from a
    const end = await getRoom(a, room.id)
    expect(end.members.find((m) => m.user.id === a.id)?.state).toBe('eliminated')
    expect(end.status).toBe('finished') // nobody left
  })

  it('accepts plausible progress, throttles bursts, rejects implausible writes, and never leaks boards', async () => {
    const { a, room } = await startTwo()
    await a.client.post(`/api/rooms/${room.id}/enter`)
    advance(6000)
    const ok = await a.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/progress`, progress())
    expect(ok.status).toBe(200)
    // client-sent extras are ignored; the stored value is rebuilt from sanitized fields
    const throttled = await a.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/progress`, progress({ score: 200 }))
    expect(throttled.status).toBe(200)
    const mine = throttled.body.room.members.find((m) => m.user.id === a.id)!.progress as { score: number }
    expect(mine.score).toBe(100)

    advance(1000)
    const cheat = await a.client.post(`/api/rooms/${room.id}/progress`, progress({ score: 9_000_000, level: 9 }))
    expect(cheat.status).toBe(400)
    expect(cheat.body).toEqual({ error: 'invalid_action' })
    expect((await a.client.post(`/api/rooms/${room.id}/progress`, { score: 'lots' })).status).toBe(400)

    const sync = await a.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/sync`)
    const text = JSON.stringify(sync.body)
    expect(text).not.toContain('secret')
    expect(text).not.toContain('boards')
    expect(JSON.stringify((await a.client.get(`/api/rooms/${room.id}`)).body)).not.toContain('boards')
    const row = await env.DB.prepare('SELECT secret_json FROM rooms WHERE id = ?').bind(room.id).first<{ secret_json: string }>()
    expect(JSON.parse(row!.secret_json).boards).toHaveLength(10)
  })

  it('redacts live boards of opponents for active contestants only', async () => {
    const { a, b, room } = await startTwo()
    await a.client.post(`/api/rooms/${room.id}/enter`)
    await b.client.post(`/api/rooms/${room.id}/enter`)
    advance(3000)
    const mat = [[1, 2], [2, 1]]
    await a.client.post(`/api/rooms/${room.id}/progress`, progress({ mat, lastPath: [{ x: 1, y: 1 }] }))
    const bView = await getRoom(b, room.id)
    const seenByB = bView.members.find((m) => m.user.id === a.id)!.progress as Record<string, unknown>
    expect(seenByB['score']).toBe(100)
    expect(seenByB).not.toHaveProperty('mat')
    expect(seenByB).not.toHaveProperty('lastPath')
    const own = (await getRoom(a, room.id)).members.find((m) => m.user.id === a.id)!.progress as Record<string, unknown>
    expect(own['mat']).toEqual(mat)
    const spec = await newPlayer('spec')
    const specView = await joinRoom(spec, room.id)
    expect((specView.members.find((m) => m.user.id === a.id)!.progress as Record<string, unknown>)['mat']).toEqual(mat)
  })

  it('finishes on the clock, records ONE match with server-computed standings, stats and leaderboard', async () => {
    const { a, b, room } = await startTwo()
    await a.client.post(`/api/rooms/${room.id}/enter`)
    await b.client.post(`/api/rooms/${room.id}/enter`)
    advance(10_000)
    await a.client.post(`/api/rooms/${room.id}/progress`, progress({ score: 300, level: 2 }))
    await b.client.post(`/api/rooms/${room.id}/progress`, progress({ score: 150 }))
    advance(10 * 60_000 - 10_000 + 500)
    const finished = await getRoom(a, room.id)
    expect(finished.status).toBe('finished')
    expect(finished.matchId).toBeNull() // settles after the 3 s progress grace
    // progress inside the grace window is still accepted
    advance(1000)
    expect((await a.client.post(`/api/rooms/${room.id}/progress`, progress({ score: 320, level: 2, remainPieces: 90 }))).status).toBe(200)
    advance(2000)
    const settled = await getRoom(a, room.id)
    expect(settled.matchId).not.toBeNull()
    for (let i = 0; i < 3; i++) await getRoom(b, room.id)
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM matches').first<{ n: number }>())!.n).toBe(1)
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM match_participants').first<{ n: number }>())!.n).toBe(2)

    const match = (await a.client.get<MatchDetailResponse>(`/api/matches/${settled.matchId}`)).body.match
    expect(match.ranked).toBe(true)
    expect(match.mode).toBe('room')
    expect(match.participants.map((p) => [p.user.id, p.placement, p.score])).toEqual([
      [a.id, 1, 320],
      [b.id, 2, 150],
    ])
    expect(match.participants[0]!.ratingDelta).toBe(16)
    expect(match.participants[1]!.ratingDelta).toBe(-16)

    const profile = await a.client.get<{ stats: Array<{ gameId: string; played: number; wins: number; totalScore: number; bestScore: number; rating: number }> }>(`/api/users/${a.username}`)
    expect(profile.body.stats.find((s) => s.gameId === 'pikachu')).toMatchObject({ played: 1, wins: 1, totalScore: 320, bestScore: 320, rating: 1016 })

    const board = await a.client.get<LeaderboardResponse>('/api/leaderboard/pikachu')
    expect(board.body.metric).toBe('totalScore')
    expect(board.body.entries.map((e) => [e.user.id, e.rank, e.totalScore])).toEqual([[a.id, 1, 320], [b.id, 2, 150]])
    const week = await a.client.get<LeaderboardResponse>('/api/leaderboard/pikachu?period=week')
    expect(week.body.entries).toHaveLength(2)
    advance(8 * 24 * 3600_000)
    expect((await a.client.get<LeaderboardResponse>('/api/leaderboard/pikachu?period=week')).body.entries).toHaveLength(0)
    expect((await a.client.get<LeaderboardResponse>('/api/leaderboard/pikachu?period=all')).body.entries).toHaveLength(2)
    const history = await a.client.get<{ matches: unknown[]; nextCursor: string | null }>(`/api/users/${a.username}/matches?game=pikachu`)
    expect(history.body.matches).toHaveLength(1)
    const overview = await a.client.get<{ players: number; perGame: Array<{ gameId: string; matches: number }> }>('/api/stats/overview')
    expect(overview.body.players).toBe(2)
    expect(overview.body.perGame.find((g) => g.gameId === 'pikachu')?.matches).toBe(1)
  })

  it('keeps simultaneous entries of one user idempotent (no elimination on the lost race)', async () => {
    const { a, room } = await startTwo()
    const [x, y] = await Promise.all([
      a.client.post(`/api/rooms/${room.id}/enter`),
      a.client.post(`/api/rooms/${room.id}/enter`),
    ])
    expect([x.status, y.status]).toEqual([200, 200])
    expect((await getRoom(a, room.id)).members.find((m) => m.user.id === a.id)?.state).toBe('playing')
  })

  it('does not count tied first places as wins', async () => {
    const { a, b, room } = await startTwo()
    await a.client.post(`/api/rooms/${room.id}/enter`)
    await b.client.post(`/api/rooms/${room.id}/enter`)
    advance(10_000)
    await a.client.post(`/api/rooms/${room.id}/progress`, progress({ score: 200 }))
    await b.client.post(`/api/rooms/${room.id}/progress`, progress({ score: 200 }))
    advance(10 * 60_000 + 4000)
    await getRoom(a, room.id)
    const rows = await env.DB.prepare('SELECT placement, win FROM match_participants').all<{ placement: number; win: number }>()
    expect(rows.results.map((r) => [r.placement, r.win])).toEqual([[1, 0], [1, 0]])
    const profile = await a.client.get<{ stats: Array<{ gameId: string; wins: number }> }>(`/api/users/${a.username}`)
    expect(profile.body.stats.find((s) => s.gameId === 'pikachu')?.wins).toBe(0)
    // the secret boards are dropped once the match is recorded
    const row = await env.DB.prepare('SELECT secret_json FROM rooms WHERE id = ?').bind(room.id).first<{ secret_json: string | null }>()
    expect(row!.secret_json).toBeNull()
  })

  it('dates a room abandoned by everyone at the last heartbeat plus the stale window', async () => {
    const { a, room } = await startTwo()
    await a.client.post(`/api/rooms/${room.id}/enter`)
    const start = Date.now()
    advance(15_000)
    await a.client.post(`/api/rooms/${room.id}/progress`, progress())
    advance(5 * 60_000)
    const view = await getRoom(a, room.id)
    expect(view.status).toBe('finished')
    expect(view.endedAt).toBe(start + 15_000 + 90_000)
  })

  it('does not rank rooms with changed rules (no rating, no total score)', async () => {
    const a = await newPlayer('pa')
    const room = await createRoom(a, 'pikachu', { settings: { pointsPerLevel: 1000 } })
    await startRoom(a, room.id)
    await a.client.post(`/api/rooms/${room.id}/enter`)
    advance(10_000)
    await a.client.post(`/api/rooms/${room.id}/progress`, progress({ score: 400 }))
    advance(10 * 60_000 + 4000)
    const view = await getRoom(a, room.id)
    const match = (await a.client.get<MatchDetailResponse>(`/api/matches/${view.matchId}`)).body.match
    expect(match.ranked).toBe(false)
    expect((await a.client.get<LeaderboardResponse>('/api/leaderboard/pikachu')).body.entries).toHaveLength(0)
  })

  it('a single-player ranked room counts toward totals', async () => {
    const a = await newPlayer('solo')
    const room = await createRoom(a, 'pikachu')
    await startRoom(a, room.id)
    await a.client.post(`/api/rooms/${room.id}/enter`)
    advance(10_000)
    await a.client.post(`/api/rooms/${room.id}/progress`, progress({ score: 250 }))
    advance(10 * 60_000 + 4000)
    await getRoom(a, room.id)
    const board = await a.client.get<LeaderboardResponse>('/api/leaderboard/pikachu')
    expect(board.body.entries[0]).toMatchObject({ totalScore: 250, wins: 0, rating: 1000 })
  })

  it('records solo results as unranked history with server-side bounds', async () => {
    const p = await newPlayer('solo')
    const ok = await p.client.post<MatchDetailResponse>('/api/solo/pikachu/results', { score: 500, level: 2, durationSeconds: 120, outcome: 'time_up' })
    expect(ok.status).toBe(200)
    expect(ok.body.match).toMatchObject({ mode: 'solo', ranked: false, roomId: null })
    const profile = await p.client.get<{ stats: Array<{ gameId: string; played: number; bestScore: number; totalScore: number; rating: number }> }>(`/api/users/${p.username}`)
    expect(profile.body.stats.find((s) => s.gameId === 'pikachu')).toMatchObject({ played: 1, bestScore: 500, totalScore: 0, rating: 1000 })
    expect((await p.client.post('/api/solo/pikachu/results', { score: 9_000_000, level: 2, durationSeconds: 120, outcome: 'x' })).body).toEqual({ error: 'invalid_body' })
    expect((await p.client.post('/api/solo/pikachu/results', { score: 100, level: 50, durationSeconds: 60, outcome: 'x' })).body).toEqual({ error: 'invalid_body' })
    expect((await p.client.post('/api/solo/ludo/results', { score: 1, level: 1, durationSeconds: 60, outcome: 'x' })).body).toEqual({ error: 'not_supported' })
    expect((await p.client.get<LeaderboardResponse>('/api/leaderboard/pikachu')).body.entries).toHaveLength(0)
  })
})
