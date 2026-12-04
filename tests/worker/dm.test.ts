import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DmConversation, DirectMessage, OnlineUser } from '../../src/shared/api'
import { Client, advance, createRoom, joinRoom, newPlayer, resetDb, type Player } from './helpers'

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
  await resetDb()
})
afterEach(() => vi.useRealTimers())

const send = async (from: Player, to: Player, text: string) => {
  advance(1100)
  return from.client.post<{ message: DirectMessage }>(`/api/dm/${to.id}`, { text })
}
const unread = async (p: Player) => (await p.client.get<{ unreadDm: number }>('/api/presence')).body.unreadDm

describe('presence', () => {
  it('requires login', async () => {
    expect((await new Client().get('/api/presence')).status).toBe(401)
  })

  it('lists recently seen users with their open room and drops idle ones', async () => {
    const a = await newPlayer('pa')
    const b = await newPlayer('pb')
    const room = await createRoom(b, 'pikachu')
    const res = await a.client.get<{ users: OnlineUser[] }>('/api/presence')
    const byId = new Map(res.body.users.map((u) => [u.user.id, u]))
    expect(byId.get(a.id)?.room).toBeNull()
    expect(byId.get(b.id)?.room).toMatchObject({ id: room.id, gameId: 'pikachu', status: 'waiting', role: 'player' })

    advance(60_000)
    await a.client.get('/api/presence') // only a stays active
    advance(70_000)
    const later = await a.client.get<{ users: OnlineUser[] }>('/api/presence')
    expect(later.body.users.map((u) => u.user.id)).toEqual([a.id])
  })

  it('marks a user watching a room as a spectator, not a player', async () => {
    const host = await newPlayer('ph')
    const watcher = await newPlayer('pw')
    const room = await createRoom(host, 'pikachu')
    await joinRoom(watcher, room.id, { asSpectator: true })
    const res = await host.client.get<{ users: OnlineUser[] }>('/api/presence')
    const byId = new Map(res.body.users.map((u) => [u.user.id, u]))
    expect(byId.get(watcher.id)?.room).toMatchObject({ id: room.id, role: 'spectator' })
    expect(byId.get(host.id)?.room).toMatchObject({ id: room.id, role: 'player' })
  })
})

describe('direct messages', () => {
  it('requires login', async () => {
    expect((await new Client().get('/api/dm')).status).toBe(401)
    expect((await new Client().post('/api/dm/1', { text: 'hi' })).status).toBe(401)
  })

  it('sends, reads incrementally and rejects invalid targets and texts', async () => {
    const a = await newPlayer('da')
    const b = await newPlayer('db')
    const m1 = await send(a, b, '  xin chào  ')
    expect(m1.status).toBe(200)
    expect(m1.body.message).toMatchObject({ fromId: a.id, text: 'xin chào' })
    const m2 = await send(b, a, 'chào bạn')

    const thread = await a.client.get<{ peer: { id: number }; messages: DirectMessage[] }>(`/api/dm/${b.id}`)
    expect(thread.body.peer.id).toBe(b.id)
    expect(thread.body.messages.map((m) => m.text)).toEqual(['xin chào', 'chào bạn'])
    const inc = await a.client.get<{ messages: DirectMessage[] }>(`/api/dm/${b.id}?after=${m1.body.message.id}`)
    expect(inc.body.messages.map((m) => m.id)).toEqual([m2.body.message.id])

    expect((await send(a, a, 'me')).status).toBe(400)
    expect((await a.client.post('/api/dm/999999', { text: 'x' })).status).toBe(404)
    expect((await send(a, b, '   ')).status).toBe(400)
    expect((await send(a, b, 'x'.repeat(301))).status).toBe(400)
    expect((await send(a, b, 'gif:https://evil.example/x.gif')).status).toBe(400)
  })

  it('paces the sender', async () => {
    const a = await newPlayer('pc')
    const b = await newPlayer('pd')
    await send(a, b, 'one')
    expect((await a.client.post(`/api/dm/${b.id}`, { text: 'two' })).status).toBe(429)
  })

  it('tracks unread per conversation until marked read', async () => {
    const a = await newPlayer('ua')
    const b = await newPlayer('ub')
    const c = await newPlayer('uc')
    await send(a, b, 'one')
    await send(a, b, 'two')
    await send(c, b, 'three')
    expect(await unread(b)).toBe(3)
    expect(await unread(a)).toBe(0)

    const list = await b.client.get<{ conversations: DmConversation[] }>('/api/dm')
    expect(list.body.conversations.map((x) => [x.peer.id, x.unread, x.last.text])).toEqual([
      [c.id, 1, 'three'],
      [a.id, 2, 'two'],
    ])

    expect((await b.client.post(`/api/dm/${a.id}/read`)).status).toBe(200)
    expect(await unread(b)).toBe(1)
    await send(a, b, 'four')
    expect(await unread(b)).toBe(2)
  })

  it('marks read only up to upTo and keeps counts right across send, read and prune', async () => {
    const a = await newPlayer('ca')
    const b = await newPlayer('cb')
    const m1 = await send(a, b, 'one')
    await send(a, b, 'two')
    expect(await unread(b)).toBe(2)
    await b.client.post(`/api/dm/${a.id}/read`, { upTo: m1.body.message.id })
    expect(await unread(b)).toBe(1)
    await b.client.post(`/api/dm/${a.id}/read`)
    expect(await unread(b)).toBe(0)
    await b.client.post(`/api/dm/${a.id}/read`, { upTo: 1 }) // never moves backwards
    expect(await unread(b)).toBe(0)
    expect((await b.client.post(`/api/dm/${a.id}/read`, { upTo: -1 })).status).toBe(400)

    // 205 unread messages, 200 retained: the counter never exceeds what still exists.
    for (let i = 0; i < 205; i++) await send(a, b, `n${i}`)
    expect(await unread(b)).toBe(200)
    const list = await b.client.get<{ conversations: DmConversation[] }>('/api/dm')
    expect(list.body.conversations[0]!.unread).toBe(200)
    await b.client.post(`/api/dm/${a.id}/read`)
    expect(await unread(b)).toBe(0)
  }, 60_000)

  it('never shows a conversation to a third user', async () => {
    const a = await newPlayer('ta')
    const b = await newPlayer('tb')
    const spy = await newPlayer('tc')
    await send(a, b, 'secret')
    expect((await spy.client.get<{ conversations: unknown[] }>('/api/dm')).body.conversations).toEqual([])
    expect((await spy.client.get<{ messages: unknown[] }>(`/api/dm/${a.id}`)).body.messages).toEqual([])
  })

  it('keeps only the newest 200 messages of a conversation', async () => {
    const a = await newPlayer('ra')
    const b = await newPlayer('rb')
    for (let i = 0; i < 205; i++) await send(i % 2 ? b : a, i % 2 ? a : b, `m${i}`)
    const res = await a.client.get<{ messages: DirectMessage[] }>(`/api/dm/${b.id}?after=1`)
    expect(res.body.messages).toHaveLength(200)
    expect(res.body.messages.at(-1)!.text).toBe('m204')
    expect(res.body.messages[0]!.text).toBe('m5')
  }, 60_000)
})

describe('room sync chatLastId', () => {
  it('reports the newest chat id to members only', async () => {
    const a = await newPlayer('ca')
    const room = await createRoom(a, 'pikachu')
    const before = await a.client.post<{ chatLastId: number }>(`/api/rooms/${room.id}/sync`)
    expect(before.body.chatLastId).toBe(0)
    advance(2000)
    const msg = await a.client.post<{ message: { id: number } }>(`/api/rooms/${room.id}/chat`, { text: 'hi' })
    const after = await a.client.post<{ chatLastId: number }>(`/api/rooms/${room.id}/sync`)
    expect(after.body.chatLastId).toBe(msg.body.message.id)
    const visitor = await newPlayer('cb')
    expect((await visitor.client.get<{ chatLastId: number }>(`/api/rooms/${room.id}`)).body.chatLastId).toBe(0)
  })
})
