// Subjects of the individual rounds: a contestant is not given a subject twice in their turn, and
// the contestants of a round get the same set of subjects where the bank and their history allow.
import { env } from 'cloudflare:workers'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoomView } from '../../src/shared/api'
import { GRACE_MS } from '../../src/shared/games/olympia/engine'
import type { OlympiaState, SubjectWish } from '../../src/shared/games/olympia/types'
import { drawQuestion, resetOlympiaBankCache } from '../../src/worker/db/olympia'
import { resetThrottles } from '../../src/worker/services/roomActions'
import { resetSweepThrottle } from '../../src/worker/services/sweep'
import { advance, createRoom, getRoom, joinRoom, newPlayer, resetDb, seededRng, startRoom, type Player } from './helpers'

const SUBJECTS = ['Math', 'History', 'Biology', 'Physics', 'English', 'Literature', 'Chemistry', 'Geography']
const DAY_MS = 24 * 60 * 60_000
/** Filler rows in a subject of their own, so that two rows of 'Rare' are seldom hit by chance. */
const FILLER = 6000

async function seedBank(): Promise<void> {
  const rows: Array<[string, string, string, string]> = []
  let n = 0
  const add = (match: string, round: string, subject: string) => rows.push([`s${++n}`, match, round, subject])
  for (const subject of SUBJECTS) {
    for (let i = 0; i < 15; i++) add('M1', 'KD', subject)
    for (let i = 0; i < 8; i++) add('M1', 'VD', subject)
  }
  for (let m = 1; m <= 3; m++) for (let r = 1; r <= 4; r++) rows.push([`9-M${m}-VCNV-${r}`, `M${m}`, 'VCNV', 'Literature'])
  for (let i = 0; i < 2; i++) add('M1', 'VD', 'Rare')
  const stmt = env.DB.prepare(
    `INSERT INTO olympia_questions (qid, season, match_code, round, subject, question, answer) VALUES (?1, 9, ?2, ?3, ?4, 'Câu ' || ?1, 'Đáp ' || ?1)`
  )
  await env.DB.batch(rows.map((r) => stmt.bind(...r)))
}

/** Adds rows of an obstacle-less VCNV subject: they widen the id range without being drawable here. */
async function widenBank(): Promise<void> {
  await env.DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
     INSERT OR IGNORE INTO olympia_questions (qid, season, match_code, round, subject, question, answer)
     SELECT 'filler-' || i, 9, 'F' || i, 'VCNV', 'Filler', 'Câu ' || i, 'Đáp ' || i FROM n`
  )
    .bind(FILLER)
    .run()
  resetOlympiaBankCache()
}

beforeAll(seedBank)
beforeEach(async () => {
  resetThrottles()
  resetSweepThrottle()
  await resetDb()
  await env.DB.prepare("DELETE FROM olympia_questions WHERE subject = 'Filler'").run()
  resetOlympiaBankCache()
})
afterEach(() => vi.useRealTimers())

const wish = (taken: string[], wanted: string[] = []): SubjectWish => ({ taken, wanted })

async function idsOf(round: 'KD' | 'VD', ...subjects: string[]): Promise<number[]> {
  const res = await env.DB.prepare('SELECT id, subject FROM olympia_questions WHERE round = ? ORDER BY id').bind(round).all<{ id: number; subject: string }>()
  return res.results.filter((r) => subjects.length === 0 || subjects.includes(r.subject)).map((r) => r.id)
}

async function markSeen(userId: number, questionIds: number[], daysAgo: number): Promise<void> {
  const stmt = env.DB.prepare('INSERT OR REPLACE INTO olympia_seen (user_id, question_id, seen_at) VALUES (?, ?, ?)')
  await env.DB.batch(questionIds.map((id) => stmt.bind(userId, id, Date.now() - daysAgo * DAY_MS)))
}

/** The subjects of repeated draws with the same wish, in alphabetical order. */
async function drawnSubjects(round: 'KD' | 'VD', subjects: SubjectWish, userIds: number[] = [], used: number[] = [], draws = 30): Promise<string[]> {
  const rng = seededRng(5)
  const found = new Set<string>()
  for (let i = 0; i < draws; i++) {
    const q = await drawQuestion(env.DB, round, used, rng, { userIds, now: Date.now() }, subjects)
    expect(used).not.toContain(q!.id)
    found.add(q!.subject)
  }
  return [...found].sort()
}

describe('subject wishes: draws', () => {
  it.each(['KD', 'VD'] as const)('%s: never gives a subject the contestant already had', async (round) => {
    const taken = ['Math', 'History', 'Biology', 'Physics', 'English']
    const found = await drawnSubjects(round, wish(taken), [], [], 60)
    expect(found.filter((s) => taken.includes(s))).toEqual([])
    expect(found.length).toBeGreaterThan(1)
  })

  it.each(['KD', 'VD'] as const)('%s: gives a subject the other contestants had', async (round) => {
    expect(await drawnSubjects(round, wish([], ['Physics']))).toEqual(['Physics'])
    expect(await drawnSubjects(round, wish(['Math'], ['Chemistry', 'English']), [], [], 60)).toEqual(['Chemistry', 'English'])
  })

  it('finds a wanted subject that is too rare to be hit by chance', async () => {
    await widenBank()
    expect(await drawnSubjects('VD', wish(['Math'], ['Rare']))).toEqual(['Rare'])
  })

  it('moves to another new subject once the wanted one has no question left in the match', async () => {
    const found = await drawnSubjects('VD', wish(['Math'], ['Rare']), [], await idsOf('VD', 'Rare'))
    expect(found).not.toContain('Math')
    expect(found).not.toContain('Rare')
  })

  it('prefers an unseen question of a new subject over a seen one of the wanted subject', async () => {
    const p = await newPlayer('sa')
    await markSeen(p.id, await idsOf('VD', 'Physics'), 5)
    const found = await drawnSubjects('VD', wish(['History'], ['Physics']), [p.id])
    expect(found).not.toContain('Physics')
    expect(found).not.toContain('History')
  })

  it('keeps the wanted subject when everything has been seen', async () => {
    const p = await newPlayer('sb')
    await markSeen(p.id, await idsOf('VD'), 1)
    expect(await drawnSubjects('VD', wish(['History'], ['Physics']), [p.id])).toEqual(['Physics'])
  })

  it('never repeats a subject just to get an unseen question', async () => {
    const p = await newPlayer('sc')
    const fresh = await idsOf('VD', 'Math')
    await markSeen(p.id, (await idsOf('VD')).filter((id) => !fresh.includes(id)), 3)
    expect(await drawnSubjects('VD', wish(['Math']), [p.id])).not.toContain('Math')
  })

  it('repeats a subject only when the round has no other left', async () => {
    const everything = [...SUBJECTS, 'Rare']
    const q = await drawQuestion(env.DB, 'VD', [], seededRng(9), { userIds: [], now: 0 }, wish(everything))
    expect(everything).toContain(q!.subject)
    const used = (await idsOf('VD')).filter((id) => id !== q!.id)
    expect((await drawQuestion(env.DB, 'VD', used, seededRng(9), { userIds: [], now: 0 }, wish(everything)))!.id).toBe(q!.id)
  })
})

const stateOf = (room: RoomView): OlympiaState => room.gameState as OlympiaState

/** Lets the whole match time out, noting the subjects each contestant was asked in their own turns. */
async function playOut(p: Player, roomId: number): Promise<Record<'KD1' | 'VD', Record<string, string[]>>> {
  const turns: Record<'KD1' | 'VD', Record<string, string[]>> = { KD1: {}, VD: {} }
  const noted = new Set<number>()
  let view = await getRoom(p, roomId)
  for (let i = 0; i < 300 && stateOf(view).phase !== 'over'; i++) {
    const s = stateOf(view)
    if ((s.round === 'KD1' || s.round === 'VD') && s.question && !noted.has(s.question.id)) {
      noted.add(s.question.id)
      ;(turns[s.round][s.players[s.turn]!.username] ??= []).push(s.question.subject)
    }
    advance(Math.max(0, s.deadline - Date.now()) + GRACE_MS)
    view = await getRoom(p, roomId)
  }
  expect(stateOf(view).phase).toBe('over')
  return turns
}

describe('subject wishes: matches', { timeout: 60_000 }, () => {
  it('gives every contestant distinct subjects, and the same ones as the others', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
    const a = await newPlayer('ma')
    const b = await newPlayer('mb')
    const c = await newPlayer('mc')
    const created = await createRoom(a, 'olympia', { durationMinutes: 60 })
    await joinRoom(b, created.id)
    await joinRoom(c, created.id)
    await startRoom(a, created.id)

    const turns = await playOut(a, created.id)

    for (const [round, size] of [['KD1', 6], ['VD', 3]] as const) {
      const sets = Object.values(turns[round])
      expect(sets).toHaveLength(3)
      for (const asked of sets) {
        expect(asked).toHaveLength(size)
        expect(new Set(asked).size).toBe(size)
        expect([...asked].sort()).toEqual([...sets[0]!].sort())
      }
    }
  })
})
