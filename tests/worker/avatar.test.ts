import { env } from 'cloudflare:workers'
import { SELF } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { Client, ORIGIN, createRoom, newPlayer, resetDb } from './helpers'

beforeEach(resetDb)

/** A minimal byte string with a real WebP signature (RIFF....WEBP) followed by filler. */
function webpBytes(size = 64): Uint8Array {
  const b = new Uint8Array(size)
  b.set([0x52, 0x49, 0x46, 0x46], 0)
  b.set([0x57, 0x45, 0x42, 0x50], 8)
  for (let i = 12; i < size; i++) b[i] = i % 251
  return b
}

function dataUrl(mime: string, bytes: Uint8Array): string {
  let bin = ''
  for (const v of bytes) bin += String.fromCharCode(v)
  return `data:${mime};base64,${btoa(bin)}`
}

interface MeBody {
  user: { id: number; avatarUrl: string | null }
}

describe('avatar', () => {
  it('uploads, serves (cacheable, versioned), shows up in user joins and deletes the picture', async () => {
    const p = await newPlayer('pic')
    const bytes = webpBytes(200)
    const up = await p.client.post<MeBody>('/api/account/avatar', { image: dataUrl('image/webp', bytes) })
    expect(up.status).toBe(200)
    const url = up.body.user.avatarUrl!
    expect(url).toMatch(new RegExp(`^/api/avatars/${p.id}\\?v=\\d+$`))

    // The session user and the public profile carry the same URL.
    expect((await p.client.get<MeBody>('/api/auth/me')).body.user.avatarUrl).toBe(url)
    const profile = await new Client().get<{ user: { avatarUrl: string | null } }>(`/api/users/${p.username}`)
    expect(profile.body.user.avatarUrl).toBe(url)
    // ...and so do the room's member list and the room list (owner join).
    const room = await createRoom(p, 'ludo')
    expect(room.members.find((m) => m.user.id === p.id)?.user.avatarUrl).toBe(url)
    const list = await p.client.get<{ rooms: { id: number; owner: { avatarUrl: string | null } | null }[] }>('/api/rooms')
    expect(list.body.rooms.find((r) => r.id === room.id)?.owner?.avatarUrl).toBe(url)

    // Anyone can fetch the bytes; the response is immutable-cacheable and typed from the stored mime.
    const img = await SELF.fetch(`${ORIGIN}${url}`)
    expect(img.status).toBe(200)
    expect(img.headers.get('content-type')).toBe('image/webp')
    expect(img.headers.get('cache-control')).toContain('immutable')
    expect(img.headers.get('x-content-type-options')).toBe('nosniff')
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(bytes)

    const del = await p.client.post<MeBody>('/api/account/avatar/delete')
    expect(del.body.user.avatarUrl).toBeNull()
    expect((await SELF.fetch(`${ORIGIN}${url}`)).status).toBe(404)
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM user_avatars').first<{ n: number }>())!.n).toBe(0)
  })

  it('rejects anonymous callers, wrong types, mismatched signatures and oversized pictures', async () => {
    expect((await new Client().post('/api/account/avatar', { image: dataUrl('image/webp', webpBytes()) })).body).toEqual({ error: 'unauthorized' })
    const p = await newPlayer('bad')
    const post = (image: string) => p.client.post('/api/account/avatar', { image })
    // SVG (scriptable) and other types are refused outright.
    expect((await post(`data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg"/>')}`)).body).toEqual({ error: 'invalid_image' })
    // Declared PNG, but the bytes are WebP.
    expect((await post(dataUrl('image/png', webpBytes()))).body).toEqual({ error: 'invalid_image' })
    expect((await post('data:image/webp;base64,not base64!')).body).toEqual({ error: 'invalid_image' })
    // Over the 40 KB cap (still under the 64 KB request limit).
    expect((await post(dataUrl('image/webp', webpBytes(41 * 1024)))).body).toEqual({ error: 'invalid_image' })
    expect((await p.client.get<MeBody>('/api/auth/me')).body.user.avatarUrl).toBeNull()
  })

  it('bumps the URL version on replace and removes the picture with the account', async () => {
    const p = await newPlayer('swap')
    const first = (await p.client.post<MeBody>('/api/account/avatar', { image: dataUrl('image/webp', webpBytes(80)) })).body.user.avatarUrl
    const jpeg = new Uint8Array(64)
    jpeg.set([0xff, 0xd8, 0xff, 0xe0])
    // Ensure a different millisecond so the version changes.
    await new Promise((r) => setTimeout(r, 5))
    const second = (await p.client.post<MeBody>('/api/account/avatar', { image: dataUrl('image/jpeg', jpeg) })).body.user.avatarUrl
    expect(second).not.toBe(first)
    expect((await SELF.fetch(`${ORIGIN}${second}`)).headers.get('content-type')).toBe('image/jpeg')

    expect((await p.client.post('/api/account/delete', { password: 'secret123' })).status).toBe(200)
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM user_avatars').first<{ n: number }>())!.n).toBe(0)
  })
})
