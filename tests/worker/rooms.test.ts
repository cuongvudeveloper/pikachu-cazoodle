import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentRoomResponse, RoomView } from '../../src/shared/api'
import { ludoMeta } from '../../src/shared/games/ludo/meta'
import { advance, createRoom, getRoom, joinRoom, newPlayer, resetDb, startRoom } from './helpers'
import { removeMember } from '../../src/worker/db/rooms'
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

const choiceA = ludoMeta.memberChoice!.options[0]!.id
const choiceB = ludoMeta.memberChoice!.options[1]!.id

describe('room setup', () => {
  it('creates a room with clamped settings, and a password-protected room needs the password', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'pikachu', { settings: { secPerPiece: 999, bogus: 1 }, password: 'roompass1' })
    expect(room.settings['secPerPiece']).toBe(10)
    expect(room.settings).not.toHaveProperty('bogus')
    expect(room.hasPassword).toBe(true)
    expect(room.me).toEqual({ role: 'player', state: 'ready', isOwner: true })

    const guest = await newPlayer('gst')
    const bad = await guest.client.post(`/api/rooms/${room.id}/join`, { password: 'nope' })
    expect(bad.body).toEqual({ error: 'room_password' })
    expect((await guest.client.post(`/api/rooms/${room.id}/join`, {})).body).toEqual({ error: 'room_password' })
    const ok = await joinRoom(guest, room.id, { password: 'roompass1' })
    expect(ok.members).toHaveLength(2)
    expect(ok.me?.isOwner).toBe(false)
  })

  it('shows visitors a read-only view and rejects member-only calls', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'ludo')
    const visitor = (await import('./helpers')).Client
    const v = new visitor()
    const view = await v.get<{ room: RoomView }>(`/api/rooms/${room.id}`)
    expect(view.body.room.me).toBeNull()
    expect((await v.post(`/api/rooms/${room.id}/sync`)).status).toBe(401)
    const stranger = await newPlayer('str')
    expect((await stranger.client.post(`/api/rooms/${room.id}/sync`)).body).toEqual({ error: 'not_member' })
    expect((await stranger.client.get(`/api/rooms/${room.id}/chat`)).body).toEqual({ error: 'not_member' })
  })

  it('seats players up to maxPlayers, then spectators; role switch respects the cap', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'ludo')
    const others = []
    for (let i = 0; i < 4; i++) {
      const p = await newPlayer('p')
      others.push(p)
      await joinRoom(p, room.id)
    }
    const view = await getRoom(owner, room.id)
    expect(view.members.filter((m) => m.role === 'player')).toHaveLength(4)
    expect(view.members.filter((m) => m.role === 'spectator')).toHaveLength(1)
    const spectator = others[3]!
    expect((await spectator.client.post(`/api/rooms/${room.id}/role`, { role: 'player' })).body).toEqual({ error: 'room_full' })
    await others[0]!.client.post(`/api/rooms/${room.id}/role`, { role: 'spectator' })
    const after = await spectator.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/role`, { role: 'player' })
    expect(after.status).toBe(200)
    const asSpec = await newPlayer('sp')
    const joined = await joinRoom(asSpec, room.id, { asSpectator: true })
    expect(joined.me?.role).toBe('spectator')
  })

  it('enforces unique choices and owner-only settings/kick', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'ludo')
    const guest = await newPlayer('gst')
    await joinRoom(guest, room.id)
    expect((await owner.client.post(`/api/rooms/${room.id}/choice`, { choice: choiceA })).status).toBe(200)
    expect((await guest.client.post(`/api/rooms/${room.id}/choice`, { choice: choiceA })).body).toEqual({ error: 'choice_taken' })
    expect((await guest.client.post(`/api/rooms/${room.id}/choice`, { choice: 'dragon' })).body).toEqual({ error: 'invalid_choice' })
    expect((await guest.client.post(`/api/rooms/${room.id}/choice`, { choice: choiceB })).status).toBe(200)

    expect((await guest.client.patch(`/api/rooms/${room.id}/settings`, { durationMinutes: 20 })).body).toEqual({ error: 'not_owner' })
    const upd = await owner.client.patch<{ room: RoomView }>(`/api/rooms/${room.id}/settings`, {
      durationMinutes: 20, name: 'Renamed', settings: { horsesPerPlayer: 99, turnSeconds: 1 },
    })
    expect(upd.body.room.durationMinutes).toBe(20)
    expect(upd.body.room.name).toBe('Renamed')
    expect(upd.body.room.settings['exit']).toBe('6')
    expect(upd.body.room.settings['turnSeconds']).toBeGreaterThanOrEqual(15)

    expect((await guest.client.post(`/api/rooms/${room.id}/kick`, { userId: owner.id })).body).toEqual({ error: 'not_owner' })
    const kicked = await owner.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/kick`, { userId: guest.id })
    expect(kicked.body.room.members).toHaveLength(1)
  })
})

describe('start, locks and leaving', () => {
  it('needs the minimum number of contestants and is owner-only', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'ludo')
    expect((await owner.client.post(`/api/rooms/${room.id}/start`)).body).toEqual({ error: 'min_players' })
    const guest = await newPlayer('gst')
    await joinRoom(guest, room.id)
    expect((await guest.client.post(`/api/rooms/${room.id}/start`)).body).toEqual({ error: 'not_owner' })
    const started = await startRoom(owner, room.id)
    expect(started.status).toBe('playing')
    expect(started.endsAt).toBe(started.startedAt! + started.durationMinutes * 60_000)
    expect(started.members.every((m) => m.choice !== null)).toBe(true)
    expect((await owner.client.post(`/api/rooms/${room.id}/start`)).body).toEqual({ error: 'room_not_waiting' })
    expect((await owner.client.patch(`/api/rooms/${room.id}/settings`, { durationMinutes: 5 })).body).toEqual({ error: 'room_not_waiting' })
  })

  it('starts only once every other contestant is ready', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'ludo')
    const guest = await newPlayer('gst')
    const watcher = await newPlayer('wat')
    const joined = await joinRoom(guest, room.id)
    await joinRoom(watcher, room.id, { asSpectator: true })
    expect(joined.members.every((m) => !m.ready)).toBe(true)
    const start = () => owner.client.post(`/api/rooms/${room.id}/start`)
    expect((await start()).body).toEqual({ error: 'players_not_ready' })

    // Spectators cannot ready up; contestants toggle their own flag.
    expect((await watcher.client.post(`/api/rooms/${room.id}/ready`, { ready: true })).body).toEqual({ error: 'not_player' })
    const ready = await guest.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/ready`, { ready: true })
    expect(ready.body.room.members.find((m) => m.user.id === guest.id)!.ready).toBe(true)
    await guest.client.post(`/api/rooms/${room.id}/ready`, { ready: false })
    expect((await start()).body).toEqual({ error: 'players_not_ready' })

    // A settings change asks everyone to confirm again; switching to spectator drops the flag too.
    await guest.client.post(`/api/rooms/${room.id}/ready`, { ready: true })
    await owner.client.patch(`/api/rooms/${room.id}/settings`, { durationMinutes: 5 })
    expect((await getRoom(owner, room.id)).members.find((m) => m.user.id === guest.id)!.ready).toBe(false)
    await guest.client.post(`/api/rooms/${room.id}/ready`, { ready: true })
    await guest.client.post(`/api/rooms/${room.id}/role`, { role: 'spectator' })
    await guest.client.post(`/api/rooms/${room.id}/role`, { role: 'player' })
    expect((await start()).body).toEqual({ error: 'players_not_ready' })

    // The owner still presses start; pressing it is their own confirmation.
    await guest.client.post(`/api/rooms/${room.id}/ready`, { ready: true })
    const started = await start()
    expect((started.body as { room: RoomView }).room.status).toBe('playing')
    expect((await guest.client.post(`/api/rooms/${room.id}/ready`, { ready: false })).body).toEqual({ error: 'room_not_waiting' })
  })

  it('locks active contestants of a running match; spectators may leave', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'ludo')
    const guest = await newPlayer('gst')
    await joinRoom(guest, room.id)
    await startRoom(owner, room.id)
    const spec = await newPlayer('spc')
    expect((await joinRoom(spec, room.id)).me?.role).toBe('spectator')

    expect((await owner.client.post(`/api/rooms/${room.id}/leave`)).body).toEqual({ error: 'locked_in_match' })
    expect((await owner.client.post('/api/rooms', { gameId: 'pikachu', name: 'x', durationMinutes: 10 })).body).toEqual({ error: 'locked_in_match' })
    const other = await createRoom(await newPlayer('oth'), 'pikachu')
    expect((await owner.client.post(`/api/rooms/${other.id}/join`, {})).body).toEqual({ error: 'locked_in_match' })
    const cur = await owner.client.get<CurrentRoomResponse>('/api/me/room')
    expect(cur.body.locked).toBe(true)
    expect(cur.body.room?.id).toBe(room.id)

    expect((await spec.client.post(`/api/rooms/${room.id}/leave`)).status).toBe(200)
    expect((await spec.client.get<CurrentRoomResponse>('/api/me/room')).body).toEqual({ room: null, locked: false })
  })

  it('transfers ownership when the owner leaves, deletes empty rooms, and joining another room leaves waiting ones', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'pikachu')
    const a = await newPlayer('a')
    const b = await newPlayer('b')
    await joinRoom(a, room.id, { asSpectator: true })
    await joinRoom(b, room.id)
    await owner.client.post(`/api/rooms/${room.id}/leave`)
    const view = await getRoom(b, room.id)
    expect(view.ownerId).toBe(b.id) // contestants first
    expect(view.members).toHaveLength(2)

    const second = await createRoom(a, 'pikachu') // leaves the first room
    expect((await getRoom(b, room.id)).members.map((m) => m.user.id)).toEqual([b.id])
    await b.client.post(`/api/rooms/${room.id}/leave`)
    expect((await a.client.get(`/api/rooms/${room.id}`)).status).toBe(404)
    expect((await a.client.get(`/api/rooms/${second.id}`)).status).toBe(200)
  })

  it('removes waiting members without a heartbeat after 5 minutes and lists rooms', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'pikachu')
    const guest = await newPlayer('gst')
    await joinRoom(guest, room.id)
    advance(4 * 60_000)
    await owner.client.post(`/api/rooms/${room.id}/sync`)
    advance(2 * 60_000)
    resetSweepThrottle()
    const list = await owner.client.get<{ rooms: Array<{ id: number; players: number; status: string }> }>('/api/rooms?status=open&game=pikachu')
    const summary = list.body.rooms.find((r) => r.id === room.id)
    expect(summary?.players).toBe(1)
  })
})

describe('simultaneous joins', () => {
  it('a duplicate join of the same user is not an error and quick play does not open extra rooms', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'pikachu')
    const guest = await newPlayer('gst')
    const [x, y] = await Promise.all([
      guest.client.post(`/api/rooms/${room.id}/join`, {}),
      guest.client.post(`/api/rooms/${room.id}/join`, {}),
    ])
    expect([x.status, y.status]).toEqual([200, 200])
    expect((await getRoom(owner, room.id)).members).toHaveLength(2)

    const host = await newPlayer('qh')
    const open = (await host.client.post<{ room: RoomView }>('/api/matchmaking/quick', { gameId: 'ludo' })).body.room
    const q = await newPlayer('qq')
    const [r1, r2] = await Promise.all([
      q.client.post<{ room: RoomView }>('/api/matchmaking/quick', { gameId: 'ludo' }),
      q.client.post<{ room: RoomView }>('/api/matchmaking/quick', { gameId: 'ludo' }),
    ])
    expect([r1.body.room.id, r2.body.room.id]).toEqual([open.id, open.id])
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM rooms WHERE game_id = 'ludo'").first<{ n: number }>()
    expect(n!.n).toBe(1)
  })
})

describe('quick play', () => {
  it('creates a numbered room, then fills it, then opens a new one', async () => {
    const a = await newPlayer('qa')
    const first = (await a.client.post<{ room: RoomView }>('/api/matchmaking/quick', { gameId: 'ludo' })).body.room
    expect(first.name).toBe(`Phòng nhanh #${first.id}`)
    const b = await newPlayer('qb')
    const joined = (await b.client.post<{ room: RoomView }>('/api/matchmaking/quick', { gameId: 'ludo' })).body.room
    expect(joined.id).toBe(first.id)
    const c = await newPlayer('qc')
    const d = await newPlayer('qd')
    await c.client.post('/api/matchmaking/quick', { gameId: 'ludo' })
    await d.client.post('/api/matchmaking/quick', { gameId: 'ludo' })
    const e = await newPlayer('qe')
    const fifth = (await e.client.post<{ room: RoomView }>('/api/matchmaking/quick', { gameId: 'ludo' })).body.room
    expect(fifth.id).not.toBe(first.id)
  })
})

describe('chat', () => {
  it('lets members chat with pacing, validates text and locks the chat when finished', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'pikachu')
    const post = (text: string) => owner.client.post<{ message: { text: string } }>(`/api/rooms/${room.id}/chat`, { text })
    expect((await post('  hello  ')).body.message.text).toBe('hello')
    expect((await post('again')).body).toEqual({ error: 'rate_limited' })
    advance(2000)
    expect((await post('x'.repeat(301))).body).toEqual({ error: 'invalid_body' })
    expect((await post('   ')).body).toEqual({ error: 'invalid_body' })
    expect((await post('second')).status).toBe(200)
    const list = await owner.client.get<{ messages: Array<{ text: string; id: number }> }>(`/api/rooms/${room.id}/chat`)
    expect(list.body.messages.map((m) => m.text)).toEqual(['hello', 'second'])
    const inc = await owner.client.get<{ messages: unknown[] }>(`/api/rooms/${room.id}/chat?after=${list.body.messages[0]!.id}`)
    expect(inc.body.messages).toHaveLength(1)

    await startRoom(owner, room.id)
    advance(11 * 60_000)
    expect((await owner.client.get(`/api/rooms/${room.id}/chat`)).body).toEqual({ error: 'room_finished' })
  })
})

describe('leave / kick racing with start', () => {
  it('a delete issued after the room started cannot remove a contestant, but still removes a spectator', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'ludo')
    const guest = await newPlayer('gst')
    await joinRoom(guest, room.id)
    const spec = await newPlayer('spc')
    await joinRoom(spec, room.id, { asSpectator: true })
    await startRoom(owner, room.id)
    // The service checked "waiting" before the start committed; the write lands afterwards.
    expect(await removeMember(env.DB, room.id, guest.id)).toBe(false)
    expect((await getRoom(owner, room.id)).members.map((m) => m.user.id)).toContain(guest.id)
    expect(await removeMember(env.DB, room.id, spec.id)).toBe(true)
  })
})

describe('leaving', () => {
  it('a contestant who forfeited a running match is no longer "in" it for /me/room, and can join elsewhere', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'ludo')
    const b = await newPlayer('bbb')
    const c = await newPlayer('ccc')
    await joinRoom(b, room.id)
    await joinRoom(c, room.id)
    await startRoom(owner, room.id)
    expect((await b.client.post(`/api/rooms/${room.id}/forfeit`)).status).toBe(200)
    expect((await getRoom(owner, room.id)).status).toBe('playing')
    expect((await b.client.get<CurrentRoomResponse>('/api/me/room')).body).toEqual({ room: null, locked: false })
    expect((await owner.client.get<CurrentRoomResponse>('/api/me/room')).body.locked).toBe(true)
  })

  it('owner leaving a waiting room hands it over, drops out of /me/room and the list, and can rejoin', async () => {
    const owner = await newPlayer('own')
    const room = await createRoom(owner, 'ludo')
    const guest = await newPlayer('gst')
    await joinRoom(guest, room.id)
    expect((await owner.client.post(`/api/rooms/${room.id}/leave`)).status).toBe(200)
    expect((await owner.client.get<CurrentRoomResponse>('/api/me/room')).body.room).toBeNull()
    const view = await getRoom(guest, room.id)
    expect(view.ownerId).toBe(guest.id)
    expect(view.me?.isOwner).toBe(true)
    expect(view.members).toHaveLength(1)
    const back = await joinRoom(owner, room.id)
    expect(back.me?.isOwner).toBe(false)
    expect((await guest.client.post(`/api/rooms/${room.id}/leave`)).status).toBe(200)
    expect((await getRoom(owner, room.id)).ownerId).toBe(owner.id)
  })
})
