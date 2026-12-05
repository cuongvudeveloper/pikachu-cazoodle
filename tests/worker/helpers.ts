import { SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { vi } from 'vitest'
import type { RoomView } from '../../src/shared/api'

export const ORIGIN = 'https://cazoodle.test'

export interface Res<T = Record<string, unknown>> {
  status: number
  body: T
  headers: Headers
}

/** A browser-like client with its own cookie jar. */
export class Client {
  cookie = ''
  constructor(readonly ip = '1.2.3.4') {}

  async call<T = Record<string, unknown>>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<Res<T>> {
    const headers: Record<string, string> = { 'cf-connecting-ip': this.ip, ...extra }
    if (method !== 'GET') headers['Origin'] ??= ORIGIN
    if (this.cookie) headers['Cookie'] = this.cookie
    const init: RequestInit = { method, headers }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = typeof body === 'string' ? body : JSON.stringify(body)
    }
    const res = await SELF.fetch(`${ORIGIN}${path}`, init)
    const set = res.headers.get('set-cookie')
    if (set) {
      const pair = set.split(';')[0]!
      this.cookie = /=$/.test(pair) ? '' : pair
    }
    const text = await res.text()
    return { status: res.status, body: (text ? JSON.parse(text) : {}) as T, headers: res.headers }
  }
  get<T = Record<string, unknown>>(path: string) {
    return this.call<T>('GET', path)
  }
  post<T = Record<string, unknown>>(path: string, body: unknown = {}) {
    return this.call<T>('POST', path, body)
  }
  patch<T = Record<string, unknown>>(path: string, body: unknown = {}) {
    return this.call<T>('PATCH', path, body)
  }
}

let counter = 0
export interface Player {
  client: Client
  id: number
  username: string
}

export async function newPlayer(prefix = 'user'): Promise<Player> {
  const username = `${prefix}${++counter}${Math.floor(Math.random() * 1e6)}`
  const client = new Client()
  const res = await client.post<{ user: { id: number } }>('/api/auth/register', { username, password: 'secret123' })
  if (res.status !== 200) throw new Error(`register failed: ${JSON.stringify(res.body)}`)
  return { client, id: res.body.user.id, username }
}

export async function createRoom(p: Player, gameId: 'pikachu' | 'ludo' | 'olympia' | 'typhu', extra: Record<string, unknown> = {}): Promise<RoomView> {
  const res = await p.client.post<{ room: RoomView }>('/api/rooms', { gameId, name: 'Test room', durationMinutes: 10, ...extra })
  if (res.status !== 200) throw new Error(`create failed: ${JSON.stringify(res.body)}`)
  return res.body.room
}

export async function joinRoom(p: Player, roomId: number, body: Record<string, unknown> = {}): Promise<RoomView> {
  const res = await p.client.post<{ room: RoomView }>(`/api/rooms/${roomId}/join`, body)
  if (res.status !== 200) throw new Error(`join failed: ${JSON.stringify(res.body)}`)
  return res.body.room
}

/** Marks every contestant ready (test shortcut; the ready route itself is covered in rooms.test.ts), then starts. */
export async function startRoom(p: Player, roomId: number): Promise<RoomView> {
  await env.DB.prepare("UPDATE room_members SET is_ready = 1 WHERE room_id = ? AND role = 'player'").bind(roomId).run()
  const res = await p.client.post<{ room: RoomView }>(`/api/rooms/${roomId}/start`)
  if (res.status !== 200) throw new Error(`start failed: ${JSON.stringify(res.body)}`)
  return res.body.room
}

export async function getRoom(p: Player, roomId: number): Promise<RoomView> {
  return (await p.client.get<{ room: RoomView }>(`/api/rooms/${roomId}`)).body.room
}

/** Moves the (mocked) clock forward; the Worker runs in the same isolate and sees it. */
export function advance(ms: number): void {
  vi.setSystemTime(Date.now() + ms)
}

export async function resetDb(): Promise<void> {
  const db = env.DB
  await db.batch([
    db.prepare('DELETE FROM turn_usage'),
    db.prepare('DELETE FROM voice_signals'),
    db.prepare('DELETE FROM voice_participants'),
    db.prepare('DELETE FROM chat_messages'),
    db.prepare('DELETE FROM dm_reads'),
    db.prepare('DELETE FROM direct_messages'),
    db.prepare('DELETE FROM match_participants'),
    db.prepare('DELETE FROM matches'),
    db.prepare('DELETE FROM user_game_stats'),
    db.prepare('DELETE FROM room_members'),
    db.prepare('DELETE FROM rooms'),
    db.prepare('DELETE FROM sessions'),
    db.prepare('DELETE FROM user_avatars'),
    db.prepare('DELETE FROM users'),
    db.prepare('DELETE FROM rate_limits'),
  ])
}

/** Deterministic bank draws (mulberry32). */
export function seededRng(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
