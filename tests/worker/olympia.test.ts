import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MatchDetailResponse, RoomView } from '../../src/shared/api'
import { GRACE_MS } from '../../src/shared/games/olympia/engine'
import type { OlympiaState } from '../../src/shared/games/olympia/types'
import { drawObstacle, drawQuestion, recordSeenStatement, resetOlympiaBankCache, vcnvRowOf } from '../../src/worker/db/olympia'
import { saveGameAndSecret } from '../../src/worker/db/rooms'
import { resetThrottles } from '../../src/worker/services/roomActions'
import { resetSweepThrottle, sweepRooms } from '../../src/worker/services/sweep'
import { advance, createRoom, getRoom, joinRoom, newPlayer, resetDb, seededRng, startRoom, type Player } from './helpers'

// A small bank laid out like the real one: each match's rows sit together (KD, then VCNV, then VD).
async function seedBank(): Promise<void> {
  const rows: Array<[string, number, string, string, string, string, string]> = []
  for (let m = 1; m <= 3; m++) {
    for (let i = 1; i <= 30; i++) rows.push([`9-M${m}-KD-${i}`, 9, `M${m}`, 'KD', 'History', `Câu khởi động ${m}.${i}?`, `Khởi động ${m} ${i}`])
    for (let r = 1; r <= 5; r++) rows.push([`9-M${m}-VCNV-${r}`, 9, `M${m}`, 'VCNV', 'Literature', `Hàng ${r} trận ${m}?`, `HANG${m}${r}`])
    for (let i = 1; i <= 12; i++) rows.push([`9-M${m}-VD-${i}`, 9, `M${m}`, 'VD', 'Physics', `Câu về đích ${m}.${i}?`, `Về đích ${m} ${i}`])
  }
  // Like many matches of the real bank: a single obstacle row, which cannot be played on its own.
  rows.push(['9-M4-VCNV-1', 9, 'M4', 'VCNV', 'Literature', 'Hàng 1 trận 4?', 'HANG41'])
  const stmt = env.DB.prepare(
    'INSERT OR IGNORE INTO olympia_questions (qid, season, match_code, round, subject, question, answer) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
  await env.DB.batch(rows.map((r) => stmt.bind(...r)))
  resetOlympiaBankCache()
}

beforeAll(seedBank)
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-03T10:00:00Z'))
  resetThrottles()
  resetSweepThrottle()
  await resetDb()
})
afterEach(() => vi.useRealTimers())

const stateOf = (room: RoomView): OlympiaState => room.gameState as OlympiaState

async function secretAnswer(roomId: number, questionId: number): Promise<string> {
  const row = await env.DB.prepare('SELECT secret_json FROM rooms WHERE id = ?').bind(roomId).first<{ secret_json: string }>()
  return (JSON.parse(row!.secret_json) as { qa: Record<string, { a: string }> }).qa[String(questionId)]!.a
}

async function startTwo(): Promise<{ a: Player; b: Player; room: RoomView }> {
  const a = await newPlayer('oa')
  const b = await newPlayer('ob')
  const room = await createRoom(a, 'olympia', { durationMinutes: 30 })
  await joinRoom(b, room.id)
  return { a, b, room: await startRoom(a, room.id) }
}

/** Lets deadlines pass (lazy transitions on read) until `done`. */
async function skipUntil(p: Player, roomId: number, done: (s: OlympiaState) => boolean): Promise<RoomView> {
  let view = await getRoom(p, roomId)
  for (let i = 0; i < 300 && !done(stateOf(view)); i++) {
    advance(Math.max(0, stateOf(view).deadline - Date.now()) + GRACE_MS)
    view = await getRoom(p, roomId)
  }
  if (!done(stateOf(view))) throw new Error(`stuck at ${stateOf(view).round}/${stateOf(view).phase}`)
  return view
}

describe('question bank', () => {
  it('draws unused questions of the asked round and whole VCNV obstacles', async () => {
    const used: number[] = []
    for (let i = 0; i < 20; i++) {
      const q = await drawQuestion(env.DB, 'VD', used, Math.random)
      expect(q).not.toBeNull()
      expect(used).not.toContain(q!.id)
      expect(q!.answer).toMatch(/^Về đích/)
      used.push(q!.id)
    }
    const obstacle = await drawObstacle(env.DB, [], Math.random)
    expect(obstacle!.map((r) => r.row).sort()).toEqual([1, 2, 3, 4, 5])
    const match = obstacle![0]!.answer.slice(4, 5)
    expect(obstacle!.every((r) => r.answer.startsWith(`HANG${match}`))).toBe(true)
    expect(vcnvRowOf('26-Final-VCNV-3')).toBe(3)
    expect(vcnvRowOf('26-Final-KD-A1.2')).toBeNull()
  })
})

describe('Olympia flow', () => {
  it('opens with the round card, then asks a question whose answer stays on the server', async () => {
    const { a, b, room } = await startTwo()
    expect(stateOf(room)).toMatchObject({ round: 'KD1', phase: 'intro' })
    const view = await skipUntil(a, room.id, (s) => s.phase === 'ask')
    const st = stateOf(view)
    expect(st.round).toBe('KD1')
    expect(st.question?.text).toMatch(/^Câu khởi động/)
    const answer = await secretAnswer(room.id, st.question!.id)
    expect(JSON.stringify(view)).not.toContain(answer)

    const onStage = st.players[st.turn]!.username === a.username ? a : b
    const other = onStage === a ? b : a
    expect((await other.client.post(`/api/rooms/${room.id}/action`, { type: 'answer', text: answer })).body).toEqual({ error: 'not_your_turn' })
    expect((await onStage.client.post(`/api/rooms/${room.id}/action`, { type: 'fly' })).body).toEqual({ error: 'invalid_action' })
    const res = await onStage.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/action`, { type: 'answer', text: answer.toLowerCase() })
    expect(res.status).toBe(200)
    const after = stateOf(res.body.room)
    expect(after).toMatchObject({ phase: 'reveal', answer })
    expect(after.players.find((p) => p.username === onStage.username)!.score).toBe(10)

    const spec = await newPlayer('os')
    await joinRoom(spec, room.id)
    expect((await spec.client.post(`/api/rooms/${room.id}/action`, { type: 'buzz' })).body).toEqual({ error: 'not_player' })
  })

  it('keeps VCNV answers hidden until everyone has answered', async () => {
    const { a, b, room } = await startTwo()
    let view = await skipUntil(a, room.id, (s) => s.round === 'VCNV' && s.phase === 'pick' && s.rows.length > 0)
    const chooser = stateOf(view).players[stateOf(view).turn]!.username === a.username ? a : b
    const other = chooser === a ? b : a
    view = (await chooser.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/action`, { type: 'pick', row: 3 })).body.room
    const q = stateOf(view).question!
    expect(q.row).toBe(3)
    const answer = await secretAnswer(room.id, q.id)
    view = (await other.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/action`, { type: 'answer', text: answer })).body.room
    expect(stateOf(view).submitted).toEqual([other.username])
    expect(JSON.stringify(await getRoom(chooser, room.id))).not.toContain(answer)
    view = (await chooser.client.post<{ room: RoomView }>(`/api/rooms/${room.id}/action`, { type: 'answer', text: 'không biết' })).body.room
    const st = stateOf(view)
    expect(st.phase).toBe('reveal')
    expect(st.rows.find((r) => r.row === 3)).toMatchObject({ status: 'open', answer })
    expect(st.attempts.find((x) => x.username === other.username)).toMatchObject({ correct: true, delta: 10 })
  })

  it('a forfeit ends a two-player match and records it as ranked', async () => {
    const { a, b, room } = await startTwo()
    expect((await b.client.post(`/api/rooms/${room.id}/forfeit`)).status).toBe(200)
    const view = await getRoom(a, room.id)
    expect(view.status).toBe('finished')
    expect(stateOf(view).phase).toBe('over')
    const match = (await a.client.get<MatchDetailResponse>(`/api/matches/${view.matchId}`)).body.match
    expect(match.ranked).toBe(true)
    expect(match.participants.map((p) => [p.user.id, p.placement, p.eliminated])).toEqual([
      [a.id, 1, false],
      [b.id, 2, true],
    ])
    const secret = await env.DB.prepare('SELECT secret_json FROM rooms WHERE id = ?').bind(room.id).first<{ secret_json: string | null }>()
    expect(secret!.secret_json).toBeNull()
  })

  it('plays a whole match on timeouts alone and finishes it', async () => {
    const { a, room } = await startTwo()
    const view = await skipUntil(a, room.id, (s) => s.phase === 'over')
    expect(view.status).toBe('finished')
    expect(stateOf(view).used.length).toBe(2 * 6 + 12 + 5 + 2 * 3)
  })
})

const DAY_MS = 24 * 60 * 60_000

async function bankIds(round: 'KD' | 'VCNV' | 'VD', ...matches: string[]): Promise<number[]> {
  const res = await env.DB.prepare('SELECT id, match_code FROM olympia_questions WHERE round = ? ORDER BY id')
    .bind(round)
    .all<{ id: number; match_code: string }>()
  return res.results.filter((r) => matches.length === 0 || matches.includes(r.match_code)).map((r) => r.id)
}

async function matchOf(questionId: number): Promise<string> {
  const row = await env.DB.prepare('SELECT match_code FROM olympia_questions WHERE id = ?').bind(questionId).first<{ match_code: string }>()
  return row!.match_code
}

async function markSeen(userId: number, questionIds: number[], daysAgo: number): Promise<void> {
  const stmt = env.DB.prepare('INSERT INTO olympia_seen (user_id, question_id, seen_at) VALUES (?, ?, ?)')
  await env.DB.batch(questionIds.map((id) => stmt.bind(userId, id, Date.now() - daysAgo * DAY_MS)))
}

async function seenBy(userId: number): Promise<Array<{ id: number; at: number }>> {
  const res = await env.DB.prepare('SELECT question_id AS id, seen_at AS at FROM olympia_seen WHERE user_id = ? ORDER BY question_id')
    .bind(userId)
    .all<{ id: number; at: number }>()
  return res.results
}

const seenIds = async (userId: number): Promise<number[]> => (await seenBy(userId)).map((r) => r.id)

/** Matches the obstacles of repeated draws come from. */
async function obstacleMatches(userIds: number[], draws = 30): Promise<string[]> {
  const rng = seededRng(7)
  const found = new Set<string>()
  for (let i = 0; i < draws; i++) {
    const rows = await drawObstacle(env.DB, [], rng, { userIds, now: Date.now() })
    found.add(await matchOf(rows![0]!.id))
  }
  return [...found].sort()
}

/** Matches the Về đích questions of repeated draws come from. */
async function vdMatches(userIds: number[], used: number[] = [], draws = 20): Promise<string[]> {
  const rng = seededRng(11)
  const found = new Set<string>()
  for (let i = 0; i < draws; i++) {
    const q = await drawQuestion(env.DB, 'VD', used, rng, { userIds, now: Date.now() })
    expect(used).not.toContain(q!.id)
    found.add(await matchOf(q!.id))
  }
  return [...found].sort()
}

describe('question history: draws', () => {
  it('skips questions a user saw in the last 30 days', async () => {
    const p = await newPlayer('ha')
    await markSeen(p.id, await bankIds('VD', 'M1'), 29)
    expect(await vdMatches([p.id])).toEqual(['M2', 'M3'])
  })

  it('treats a sighting of 30 days or more ago as unseen', async () => {
    const p = await newPlayer('hb')
    await markSeen(p.id, await bankIds('VCNV', 'M1'), 1)
    await markSeen(p.id, await bankIds('VCNV', 'M2'), 45)
    await markSeen(p.id, await bankIds('VCNV', 'M3'), 30)
    // Both expired sets come up, not only the older one.
    expect(await obstacleMatches([p.id])).toEqual(['M2', 'M3'])
  })

  it('ignores the history of users the draw is not for', async () => {
    const other = await newPlayer('hc')
    const p = await newPlayer('hd')
    await markSeen(other.id, await bankIds('VCNV', 'M1', 'M2'), 1)
    expect(await obstacleMatches([p.id])).toEqual(['M1', 'M2', 'M3'])
  })

  it('reuses the question seen longest ago when everything was seen', async () => {
    const p = await newPlayer('he')
    await markSeen(p.id, await bankIds('VD', 'M1'), 20)
    await markSeen(p.id, await bankIds('VD', 'M2', 'M3'), 1)
    expect(await vdMatches([p.id])).toEqual(['M1'])
    // Questions of the running match stay excluded even then.
    expect(await vdMatches([p.id], await bankIds('VD', 'M1'))).not.toContain('M1')
  })

  it('skips an obstacle as soon as one of its rows was seen', async () => {
    const p = await newPlayer('hf')
    await markSeen(p.id, [(await bankIds('VCNV', 'M1'))[4]!, (await bankIds('VCNV', 'M2'))[0]!], 3)
    expect(await obstacleMatches([p.id])).toEqual(['M3'])
  })

  it('reuses the obstacle seen longest ago, counting the latest sighting of any user', async () => {
    const a = await newPlayer('hg')
    const b = await newPlayer('hh')
    await markSeen(a.id, await bankIds('VCNV', 'M1'), 20)
    await markSeen(a.id, await bankIds('VCNV', 'M2'), 10)
    await markSeen(a.id, await bankIds('VCNV', 'M3'), 25)
    await markSeen(b.id, await bankIds('VCNV', 'M3'), 2)
    // M4 is unseen but has a single row, so it is never an obstacle.
    expect(await obstacleMatches([a.id, b.id])).toEqual(['M1'])
    const rows = await drawObstacle(env.DB, [], Math.random, { userIds: [a.id, b.id], now: Date.now() })
    expect(rows!.map((r) => r.row).sort()).toEqual([1, 2, 3, 4, 5])
  })
})

/** Puts a running room at the point where the engine asks the bank for the obstacle. */
async function jumpToObstacle(roomId: number): Promise<void> {
  const row = await env.DB.prepare('SELECT game_state_json FROM rooms WHERE id = ?').bind(roomId).first<{ game_state_json: string }>()
  const state: OlympiaState = { ...(JSON.parse(row!.game_state_json) as OlympiaState), round: 'VCNV', phase: 'pick', rows: [], question: null, deadline: Date.now() + 20_000 }
  await env.DB.prepare('UPDATE rooms SET game_state_json = ? WHERE id = ?').bind(JSON.stringify(state), roomId).run()
}

describe('question history: matches', { timeout: 30_000 }, () => {
  it('records each drawn question for every contestant', async () => {
    const { a, b, room } = await startTwo()
    const view = await skipUntil(a, room.id, (s) => s.phase === 'ask')
    const drawn = stateOf(view).used
    expect(drawn).toHaveLength(1)
    expect(await seenIds(a.id)).toEqual(drawn)
    expect(await seenIds(b.id)).toEqual(drawn)
  })

  it('records what a watching spectator sees without letting their history filter the draw', async () => {
    const { a, b, room } = await startTwo()
    const spec = await newPlayer('hs')
    await joinRoom(spec, room.id)
    const m3 = await bankIds('VCNV', 'M3')
    await markSeen(a.id, await bankIds('VCNV', 'M1'), 20)
    await markSeen(b.id, await bankIds('VCNV', 'M2'), 10)
    await markSeen(spec.id, m3, 1)
    await jumpToObstacle(room.id)
    const view = await getRoom(spec, room.id)
    // Had the spectator counted, every set would be seen and the oldest (M1) would come back.
    expect(stateOf(view).rows.map((r) => r.id)).toEqual(m3)
    expect(await seenBy(spec.id)).toEqual(m3.map((id) => ({ id, at: Date.now() })))
  })

  it('records nothing for a spectator who stopped polling', async () => {
    const { a, room } = await startTwo()
    const spec = await newPlayer('ht')
    await joinRoom(spec, room.id)
    advance(2 * 60_000)
    const view = await getRoom(a, room.id)
    expect(await seenIds(a.id)).toEqual(stateOf(view).used)
    expect(stateOf(view).used).toHaveLength(1)
    expect(await seenIds(spec.id)).toEqual([])
  })

  it('stops filtering for a contestant who forfeited, but still records what they watch', async () => {
    const a = await newPlayer('fa')
    const b = await newPlayer('fb')
    const c = await newPlayer('fc')
    const created = await createRoom(a, 'olympia', { durationMinutes: 30 })
    await joinRoom(b, created.id)
    await joinRoom(c, created.id)
    await startRoom(a, created.id)
    expect((await c.client.post(`/api/rooms/${created.id}/forfeit`)).status).toBe(200)
    const m3 = await bankIds('VCNV', 'M3')
    await markSeen(a.id, await bankIds('VCNV', 'M1'), 20)
    await markSeen(b.id, await bankIds('VCNV', 'M2'), 10)
    await markSeen(c.id, m3, 1)
    await jumpToObstacle(created.id)
    const view = await getRoom(c, created.id)
    expect(stateOf(view).rows.map((r) => r.id)).toEqual(m3)
    expect(await seenBy(c.id)).toEqual(m3.map((id) => ({ id, at: Date.now() })))
  })

  it('saves history only together with the state that drew the question', async () => {
    const { a, room } = await startTwo()
    const [first] = await bankIds('KD')
    const row = (await env.DB.prepare('SELECT game_state_json AS state, secret_json AS secret, state_version AS version FROM rooms WHERE id = ?')
      .bind(room.id)
      .first<{ state: string; secret: string; version: number }>())!
    const save = (version: number) =>
      saveGameAndSecret(env.DB, room.id, row.state, row.secret, version, [
        // The second id belongs to no account: an account deleted meanwhile must not fail the save.
        recordSeenStatement(env.DB, { roomId: room.id, version, userIds: [a.id, 987_654], questionIds: [first!], now: Date.now() }),
      ])
    expect(await save(row.version + 1)).toBe(false)
    expect(await seenBy(a.id)).toEqual([])
    expect(await save(row.version)).toBe(true)
    expect(await seenBy(a.id)).toEqual([{ id: first, at: Date.now() }])
    // A repeat refreshes the sighting.
    advance(DAY_MS)
    expect(await save(row.version + 1)).toBe(true)
    expect(await seenBy(a.id)).toEqual([{ id: first, at: Date.now() }])
  })
})

describe('question history: clean-up', () => {
  it('the sweep deletes sightings of 30 days or more ago', async () => {
    const p = await newPlayer('ca')
    const [old, edge, fresh] = await bankIds('KD')
    await markSeen(p.id, [old!], 31)
    await markSeen(p.id, [edge!], 30)
    await markSeen(p.id, [fresh!], 29)
    await sweepRooms(env.DB, true)
    expect(await seenIds(p.id)).toEqual([fresh])
  })

  it('goes away with the account', async () => {
    const p = await newPlayer('cb')
    await markSeen(p.id, await bankIds('VD', 'M1'), 1)
    await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(p.id).run()
    expect(await seenIds(p.id)).toEqual([])
  })
})
