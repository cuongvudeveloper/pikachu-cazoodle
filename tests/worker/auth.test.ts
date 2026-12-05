import { env } from 'cloudflare:workers'
import { SELF } from 'cloudflare:test'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Client, ORIGIN, newPlayer, resetDb } from './helpers'

beforeEach(resetDb)

describe('schema', () => {
  it('migrations applied on an empty database with the expected tables and no seeded users', async () => {
    const tables = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all<{ name: string }>()
    const names = tables.results.map((t) => t.name)
    for (const t of ['games', 'users', 'sessions', 'rooms', 'room_members', 'chat_messages', 'matches', 'match_participants', 'user_game_stats', 'rate_limits', 'olympia_questions', 'olympia_seen']) {
      expect(names).toContain(t)
    }
    const games = await env.DB.prepare('SELECT id FROM games ORDER BY id').all<{ id: string }>()
    expect(games.results.map((g) => g.id)).toEqual(['ludo', 'olympia', 'pikachu', 'typhu'])
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())!.n).toBe(0)
  })
})

describe('auth', () => {
  it('registers, reads me, logs out and logs in again', async () => {
    const c = new Client()
    expect((await c.get<{ user: unknown }>('/api/auth/me')).body.user).toBeNull()
    const reg = await c.post<{ user: { username: string; id: number } }>('/api/auth/register', { username: 'Alice', password: 'hunter22' })
    expect(reg.status).toBe(200)
    expect(c.cookie.startsWith('__Host-cz_session=')).toBe(true)
    expect((await c.get<{ user: { username: string } }>('/api/auth/me')).body.user?.username).toBe('Alice')
    expect((await c.post('/api/auth/logout')).status).toBe(200)
    expect((await c.get<{ user: unknown }>('/api/auth/me')).body.user).toBeNull()

    expect((await c.post('/api/auth/login', { username: 'alice', password: 'wrong-pass' })).body).toEqual({ error: 'invalid_credentials' })
    const login = await c.post('/api/auth/login', { username: 'alice', password: 'hunter22' })
    expect(login.status).toBe(200)
    // only the token hash is stored
    const stored = await env.DB.prepare('SELECT token_hash FROM sessions').all<{ token_hash: string }>()
    expect(stored.results.length).toBeGreaterThan(0)
    expect(c.cookie).not.toContain(stored.results[0]!.token_hash)
    const row = await env.DB.prepare('SELECT password_hash FROM users').first<{ password_hash: string }>()
    expect(row!.password_hash).toMatch(/^pbkdf2\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/)
  })

  it('rejects duplicate and invalid usernames and passwords', async () => {
    const c = new Client()
    await c.post('/api/auth/register', { username: 'Bob', password: 'hunter22' })
    expect((await new Client().post('/api/auth/register', { username: 'bob', password: 'hunter22' })).body).toEqual({ error: 'username_taken' })
    expect((await new Client().post('/api/auth/register', { username: 'a', password: 'hunter22' })).body).toEqual({ error: 'invalid_username' })
    expect((await new Client().post('/api/auth/register', { username: 'carol', password: '123' })).body).toEqual({ error: 'invalid_password' })
  })

  it('updates the profile, changes the password and deletes the account', async () => {
    const p = await newPlayer('prof')
    const patch = await p.client.patch<{ user: { displayName: string; bio: string; avatarColor: string } }>('/api/account/profile', {
      displayName: 'Nice Name', bio: 'hello', avatarColor: '#112233',
    })
    expect(patch.body.user).toMatchObject({ displayName: 'Nice Name', bio: 'hello', avatarColor: '#112233' })
    expect((await p.client.patch('/api/account/profile', { avatarColor: 'red' })).body).toEqual({ error: 'invalid_body' })

    const other = new Client()
    await other.post('/api/auth/login', { username: p.username, password: 'secret123' })
    expect((await p.client.post('/api/account/password', { currentPassword: 'nope', newPassword: 'newsecret1' })).body).toEqual({ error: 'wrong_password' })
    expect((await p.client.post('/api/account/password', { currentPassword: 'secret123', newPassword: 'newsecret1' })).status).toBe(200)
    // other sessions were revoked, this one survives
    expect((await other.get<{ user: unknown }>('/api/auth/me')).body.user).toBeNull()
    expect((await p.client.get<{ user: unknown }>('/api/auth/me')).body.user).not.toBeNull()

    expect((await p.client.post('/api/account/delete', { password: 'bad' })).body).toEqual({ error: 'wrong_password' })
    expect((await p.client.post('/api/account/delete', { password: 'newsecret1' })).status).toBe(200)
    expect((await new Client().post('/api/auth/login', { username: p.username, password: 'newsecret1' })).status).toBe(401)
  })
})

describe('http guards', () => {
  it('rejects cross-origin writes and bodies that are not JSON objects', async () => {
    const evil = await SELF.fetch(`${ORIGIN}/api/auth/login`, {
      method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{}',
    })
    expect(evil.status).toBe(403)
    expect(await evil.json()).toEqual({ error: 'csrf' })
    const noOrigin = await SELF.fetch(`${ORIGIN}/api/auth/login`, { method: 'POST', body: '{}' })
    expect(noOrigin.status).toBe(403)
    const c = new Client()
    expect((await c.post('/api/auth/login', 'not json')).body).toEqual({ error: 'invalid_body' })
    expect((await c.post('/api/auth/login', '[]')).body).toEqual({ error: 'invalid_body' })
    expect((await c.post('/api/auth/login', 'x'.repeat(70_000))).status).toBe(413)
  })

  it('answers unknown API routes with JSON 404 and sets security headers', async () => {
    const res = await new Client().get('/api/nope')
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'not_found' })
    expect(res.headers.get('content-security-policy')).toContain("script-src 'self' https://static.cloudflareinsights.com")
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(res.headers.get('strict-transport-security')).toBeTruthy()
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('rate-limits login attempts per IP and username', async () => {
    const c = new Client('9.9.9.9')
    let last = 0
    for (let i = 0; i < 16; i++) last = (await c.post('/api/auth/login', { username: 'ghost', password: 'whatever1' })).status
    expect(last).toBe(429)
  })
})

describe('signed session cookie', () => {
  it('accepts the signed cookie, treats tampered or unsigned values as anonymous and clears them', async () => {
    const p = await newPlayer('sig')
    const [name, value] = p.client.cookie.split('=') as [string, string]
    expect(value).toMatch(/^[0-9a-f]{64}\.[A-Za-z0-9_-]{43}$/)
    expect((await p.client.get<{ user: { id: number } | null }>('/api/auth/me')).body.user?.id).toBe(p.id)

    const [token, mac] = value.split('.') as [string, string]
    const tampered = new Client()
    tampered.cookie = `${name}=${token}.${mac.slice(0, -1)}${mac.endsWith('A') ? 'B' : 'A'}`
    expect((await tampered.get<{ user: unknown }>('/api/auth/me')).body.user).toBeNull()
    const unsigned = new Client()
    unsigned.cookie = `${name}=${token}`
    expect((await unsigned.get<{ user: unknown }>('/api/auth/me')).body.user).toBeNull()
    expect(unsigned.cookie).toBe('') // cleared by the response
  })

  it('fails closed when SESSION_SECRET is missing', async () => {
    const p = await newPlayer('nosecret')
    const original = env.SESSION_SECRET
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    env.SESSION_SECRET = ''
    try {
      expect((await new Client().post('/api/auth/register', { username: 'nobody1', password: 'hunter22' })).body).toEqual({ error: 'internal' })
      expect((await new Client().post('/api/auth/register', { username: 'nobody2', password: 'hunter22' })).status).toBe(500)
      expect(spy.mock.calls.flat().join(' ')).toContain('SESSION_SECRET is not configured')
      expect((await p.client.get<{ user: unknown }>('/api/auth/me')).body.user).toBeNull()
    } finally {
      env.SESSION_SECRET = original
      spy.mockRestore()
    }
  })
})
