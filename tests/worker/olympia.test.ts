import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MatchDetailResponse, RoomView } from '../../src/shared/api'
import { GRACE_MS } from '../../src/shared/games/olympia/engine'
import type { OlympiaState } from '../../src/shared/games/olympia/types'
import { drawObstacle, drawQuestion, resetOlympiaBankCache, vcnvRowOf } from '../../src/worker/db/olympia'
import { resetThrottles } from '../../src/worker/services/roomActions'
import { resetSweepThrottle } from '../../src/worker/services/sweep'
import { advance, createRoom, getRoom, joinRoom, newPlayer, resetDb, startRoom, type Player } from './helpers'

// A small bank laid out like the real one: each match's rows sit together (KD, then VCNV, then VD).
async function seedBank(): Promise<void> {
  const rows: Array<[string, number, string, string, string, string, string]> = []
  for (let m = 1; m <= 3; m++) {
    for (let i = 1; i <= 30; i++) rows.push([`9-M${m}-KD-${i}`, 9, `M${m}`, 'KD', 'History', `Câu khởi động ${m}.${i}?`, `Khởi động ${m} ${i}`])
    for (let r = 1; r <= 5; r++) rows.push([`9-M${m}-VCNV-${r}`, 9, `M${m}`, 'VCNV', 'Literature', `Hàng ${r} trận ${m}?`, `HANG${m}${r}`])
    for (let i = 1; i <= 12; i++) rows.push([`9-M${m}-VD-${i}`, 9, `M${m}`, 'VD', 'Physics', `Câu về đích ${m}.${i}?`, `Về đích ${m} ${i}`])
  }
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
