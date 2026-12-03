import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import type { AnnouncementsResponse } from '../../src/shared/api'
import { Client, newPlayer, resetDb, type Player } from './helpers'

beforeEach(resetDb)

const list = async (c: Client) => (await c.get<AnnouncementsResponse>('/api/announcements')).body
const newest = async () =>
  (await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM announcements').first<{ id: number }>())?.id ?? 0
/** What an admin does: a plain INSERT, published_at taken from the column default. */
const publish = async (title: string) => {
  await env.DB.prepare('INSERT INTO announcements (title, body) VALUES (?, ?)').bind(title, 'Dòng 1\nDòng 2').run()
  return newest()
}
const seen = async (p: Player, upTo: number) => p.client.post('/api/announcements/seen', { upTo })

describe('announcements', () => {
  it('ships the seeded announcements, newest first, to visitors without a seen marker', async () => {
    const res = await list(new Client())
    expect(res.seenId).toBeNull()
    expect(res.announcements.length).toBeGreaterThanOrEqual(9)
    const ids = res.announcements.map((a) => a.id)
    expect(ids).toEqual([...ids].sort((a, b) => b - a))
    expect(res.announcements.at(-1)?.title).toBe('Chào mừng đến với Cazoodle!')
  })

  it('starts a user at 0, clears on seen and badges again for a newer announcement', async () => {
    const p = await newPlayer('an')
    expect((await list(p.client)).seenId).toBe(0)

    const top = await newest()
    expect((await seen(p, top)).status).toBe(200)
    expect((await list(p.client)).seenId).toBe(top)

    const id = await publish('Tin mới')
    const res = await list(p.client)
    expect(res.announcements[0]).toMatchObject({ id, title: 'Tin mới', body: 'Dòng 1\nDòng 2' })
    expect(res.announcements[0]?.publishedAt).toBeGreaterThan(0)
    expect(res.seenId).toBe(top)
    expect(res.announcements.filter((a) => a.id > (res.seenId ?? 0))).toHaveLength(1)
  })

  it('never moves the marker back or past the newest announcement', async () => {
    const p = await newPlayer('am')
    const top = await newest()
    await seen(p, top + 1000)
    expect((await list(p.client)).seenId).toBe(top)
    await seen(p, 1)
    expect((await list(p.client)).seenId).toBe(top)
    // A later announcement is still new even though the client claimed a higher id earlier.
    const id = await publish('Sau đó')
    expect(id).toBeGreaterThan(top)
    expect((await list(p.client)).seenId).toBe(top)
  })

  it('keeps the marker per user', async () => {
    const a = await newPlayer('aa')
    const b = await newPlayer('ab')
    await seen(a, await newest())
    expect((await list(b.client)).seenId).toBe(0)
  })

  it('requires login and a valid body to mark as seen', async () => {
    expect((await new Client().post('/api/announcements/seen', { upTo: 1 })).status).toBe(401)
    const p = await newPlayer('av')
    expect((await p.client.post('/api/announcements/seen', { upTo: -1 })).status).toBe(400)
    expect((await p.client.post('/api/announcements/seen', {})).status).toBe(400)
  })
})
