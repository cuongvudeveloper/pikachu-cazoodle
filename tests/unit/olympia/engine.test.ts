import { describe, expect, it } from 'vitest'
import {
  advanceOnTimeout,
  applyOlympiaAction,
  bankExhausted,
  createOlympiaGame,
  dropOlympiaPlayer,
  GRACE_MS,
  INTRO_MS,
  isOlympiaState,
  KD1_QUESTIONS,
  KD2_QUESTIONS,
  needOf,
  parseOlympiaAction,
  provideObstacle,
  provideQuestion,
  rankOlympia,
  REVEAL_MS,
  subjectWishOf,
  type OlympiaGame,
} from '../../../src/shared/games/olympia/engine'
import type { DrawnQuestion, OlympiaAction, OlympiaState } from '../../../src/shared/games/olympia/types'

const T = { answerSeconds: 20, buzzSeconds: 8 }
const WRONG = 'hoàn toàn không liên quan'
let nextId = 1

function question(): DrawnQuestion {
  const id = nextId++
  return { id, subject: 'History', question: `Câu hỏi ${id}?`, answer: `Đáp án ${id}` }
}

/** Serves every question the engine waits for. */
function feed(g: OlympiaGame, now: number, rows = [1, 2, 3, 4, 5]): OlympiaGame {
  for (let i = 0; i < 8; i++) {
    const need = needOf(g.state)
    if (!need) return g
    g = need === 'VCNV' ? provideObstacle(g, rows.map((row) => ({ ...question(), row })), now) : provideQuestion(g, question(), T, now)
  }
  return g
}

/** Runs the clock past the current deadline and serves the bank. */
function expire(g: OlympiaGame): { g: OlympiaGame; now: number } {
  const now = g.state.deadline + GRACE_MS
  return { g: feed(advanceOnTimeout(g, T, now), now), now }
}

function act(g: OlympiaGame, user: string, action: OlympiaAction, now: number): OlympiaGame {
  const r = applyOlympiaAction(g, T, user, action, now)
  if (!r.ok) throw new Error(`${user} ${action.type}: ${r.error}`)
  return feed(r.game, now)
}

function refuse(g: OlympiaGame, user: string, action: OlympiaAction, now: number): string {
  const r = applyOlympiaAction(g, T, user, action, now)
  if (r.ok) throw new Error(`${user} ${action.type} was accepted`)
  return r.error
}

const right = (g: OlympiaGame) => `Đáp án ${g.state.question!.id}`
const score = (s: OlympiaState, u: string) => s.players.find((p) => p.username === u)!.score

/** Plays until `round`/`phase` (timeouts only). */
function until(g: OlympiaGame, done: (s: OlympiaState) => boolean): OlympiaGame {
  for (let i = 0; i < 400 && !done(g.state); i++) g = expire(g).g
  if (!done(g.state)) throw new Error(`stuck in ${g.state.round}/${g.state.phase}`)
  return g
}

function started(names = ['an', 'binh']): { g: OlympiaGame; now: number } {
  const g = createOlympiaGame(names, 0)
  expect(g.state.phase).toBe('intro')
  expect(advanceOnTimeout(g, T, INTRO_MS)).toBe(g) // still inside the grace window
  return expire(g)
}

describe('Khởi động, individual part', () => {
  it('asks each contestant 6 questions: +10 right, nothing for wrong, others cannot answer', () => {
    let { g, now } = started()
    expect(g.state).toMatchObject({ round: 'KD1', phase: 'ask', turn: 0, index: 0 })
    expect(g.state.question).not.toBeNull()
    expect(refuse(g, 'binh', { type: 'answer', text: 'x' }, now)).toBe('not_your_turn')
    expect(refuse(g, 'an', { type: 'buzz' }, now)).toBe('wrong_phase')
    expect(refuse(g, 'an', { type: 'answer', text: '   ' }, now)).toBe('invalid_action')
    g = act(g, 'an', { type: 'answer', text: right(g) }, now)
    expect(g.state.phase).toBe('reveal')
    expect(g.state.answer).toMatch(/^Đáp án/)
    expect(g.state.attempts).toEqual([{ username: 'an', text: expect.any(String), correct: true, delta: 10 }])
    ;({ g, now } = expire(g))
    g = act(g, 'an', { type: 'answer', text: WRONG }, now)
    expect(score(g.state, 'an')).toBe(10)
    // the remaining questions time out, then the floor passes to binh
    g = until(g, (s) => s.turn === 1)
    expect(g.state.index).toBe(0)
    expect(score(g.state, 'an')).toBe(10)
    g = until(g, (s) => s.round === 'KD2')
    expect(g.state.phase).toBe('intro')
  })

  it('keeps answers out of the public state until the reveal', () => {
    const { g } = started()
    expect(JSON.stringify(g.state)).not.toContain('Đáp án')
    expect(g.secret.qa[String(g.state.question!.id)]?.a).toMatch(/^Đáp án/)
  })

  it('accepts an answer within the grace window after the deadline, not later', () => {
    const { g } = started()
    expect(applyOlympiaAction(g, T, 'an', { type: 'answer', text: right(g) }, g.state.deadline + GRACE_MS - 1).ok).toBe(true)
    expect(refuse(g, 'an', { type: 'answer', text: right(g) }, g.state.deadline + GRACE_MS)).toBe('wrong_phase')
  })
})

describe('Khởi động, shared part', () => {
  it('the first buzzer answers: +10 right, -5 wrong or silent', () => {
    let g = until(started().g, (s) => s.round === 'KD2' && s.phase === 'buzz')
    let now = g.state.deadline - T.buzzSeconds * 1000
    expect(refuse(g, 'an', { type: 'answer', text: 'x' }, now)).toBe('wrong_phase')
    g = act(g, 'binh', { type: 'buzz' }, now)
    expect(g.state).toMatchObject({ phase: 'answer', buzzer: 'binh' })
    expect(refuse(g, 'an', { type: 'buzz' }, now)).toBe('wrong_phase')
    expect(refuse(g, 'an', { type: 'answer', text: 'x' }, now)).toBe('not_your_turn')
    const before = score(g.state, 'binh')
    g = act(g, 'binh', { type: 'answer', text: WRONG }, now)
    expect(score(g.state, 'binh')).toBe(before - 5)
    ;({ g, now } = expire(g))
    g = act(g, 'an', { type: 'buzz' }, now)
    const anBefore = score(g.state, 'an')
    g = expire(g).g // silent buzzer
    expect(score(g.state, 'an')).toBe(anBefore - 5)
    expect(g.state.attempts).toEqual([{ username: 'an', text: '', correct: false, delta: -5 }])
  })

  it('has 12 questions, then the obstacle round', () => {
    let g = until(started().g, (s) => s.round === 'KD2' && s.phase === 'buzz')
    const seen = new Set<number>()
    for (let i = 0; i < 200 && g.state.round === 'KD2'; i++) {
      if (g.state.phase === 'buzz' && g.state.question) seen.add(g.state.question.id)
      g = expire(g).g
    }
    expect(seen.size).toBe(KD2_QUESTIONS)
    expect(g.state.round).toBe('VCNV')
  })
})

describe('Vượt chướng ngại vật', () => {
  function atPick(names = ['an', 'binh']): OlympiaGame {
    return until(started(names).g, (s) => s.round === 'VCNV' && s.phase === 'pick' && s.rows.length > 0)
  }

  it('the chooser picks a row, everyone answers hidden, +10 per right answer, rows rotate', () => {
    let g = atPick()
    const now = g.state.deadline - 10_000
    expect(g.state.rows.map((r) => [r.row, r.status])).toEqual([[1, 'hidden'], [2, 'hidden'], [3, 'hidden'], [4, 'hidden'], [5, 'hidden']])
    expect(g.state.rows[0]!.letters).toBe('Đápán'.length + String(g.state.rows[0]!.id).length)
    expect(refuse(g, 'binh', { type: 'pick', row: 2 }, now)).toBe('not_your_turn')
    expect(refuse(g, 'an', { type: 'pick', row: 5 }, now)).toBe('invalid_action') // the centre tile comes last
    g = act(g, 'an', { type: 'pick', row: 2 }, now)
    expect(g.state).toMatchObject({ phase: 'ask', question: { row: 2 } })
    const kd = [score(g.state, 'an'), score(g.state, 'binh')]
    g = act(g, 'binh', { type: 'answer', text: right(g) }, now)
    expect(g.state.submitted).toEqual(['binh'])
    expect(JSON.stringify(g.state)).not.toContain(right(g)) // the typed answer stays secret
    g = act(g, 'an', { type: 'answer', text: WRONG }, now)
    expect(g.state.phase).toBe('reveal') // everyone has answered
    expect(score(g.state, 'binh')).toBe(kd[1]! + 10)
    expect(score(g.state, 'an')).toBe(kd[0])
    expect(g.state.rows.find((r) => r.row === 2)).toMatchObject({ status: 'open', answer: expect.stringMatching(/^Đáp án/) })
    g = expire(g).g
    expect(g.state).toMatchObject({ phase: 'pick', turn: 1 })
  })

  it('a row nobody answers closes; after rows 1-4 the centre tile is asked, then Về đích', () => {
    let g = atPick()
    for (let i = 0; i < 4; i++) {
      g = until(g, (s) => s.phase === 'reveal')
      g = expire(g).g
    }
    expect(g.state.rows.filter((r) => r.row <= 4).every((r) => r.status === 'closed')).toBe(true)
    expect(g.state).toMatchObject({ phase: 'ask', question: { row: 5 } })
    expect(until(g, (s) => s.round === 'VD').state.phase).toBe('intro')
  })

  it('grades a silent contestant whose name is an Object.prototype key', () => {
    let g = atPick(['constructor', 'toString'])
    g = until(g, (st) => st.phase === 'reveal')
    expect(g.state.attempts.map((x) => [x.username, x.text, x.correct])).toEqual([
      ['constructor', '', false],
      ['toString', '', false],
    ])
  })

  it('an empty bank skips the round', () => {
    const intro = until(started().g, (s) => s.round === 'VCNV' && s.phase === 'intro')
    const g = advanceOnTimeout(intro, T, intro.state.deadline + GRACE_MS) // no bank served
    expect(g.state.phase).toBe('pick')
    expect(needOf(g.state)).toBe('VCNV')
    const skipped = bankExhausted(g, 0)
    expect(skipped.state).toMatchObject({ round: 'VD', phase: 'intro' })
  })
})

describe('Về đích', () => {
  function atPack(names = ['an', 'binh', 'chi']): OlympiaGame {
    return until(started(names).g, (s) => s.round === 'VD' && s.phase === 'pick')
  }

  it('validates the pack: three questions of 20 or 30 points, one optional star', () => {
    expect(parseOlympiaAction({ type: 'pack', values: [20, 30, 20], star: 1 })).toEqual({ type: 'pack', values: [20, 30, 20], star: 1 })
    expect(parseOlympiaAction({ type: 'pack', values: [20, 30] })).toBeNull()
    expect(parseOlympiaAction({ type: 'pack', values: [20, 30, 40], star: null })).toBeNull()
    expect(parseOlympiaAction({ type: 'pack', values: [20, 20, 20], star: 3 })).toBeNull()
    expect(parseOlympiaAction({ type: 'pick', row: 5 })).toBeNull()
    expect(parseOlympiaAction({ type: 'fly' })).toBeNull()
  })

  it('star doubles a right answer; a 30-point question gets 5 more seconds', () => {
    let g = atPack()
    const now = g.state.deadline - 10_000
    expect(refuse(g, 'binh', { type: 'pack', values: [20, 20, 20], star: null }, now)).toBe('not_your_turn')
    g = act(g, 'an', { type: 'pack', values: [30, 20, 20], star: 0 }, now)
    expect(g.state.question).toMatchObject({ value: 30, star: true })
    expect(g.state.deadline).toBe(now + T.answerSeconds * 1000 + 5000)
    const before = score(g.state, 'an')
    g = act(g, 'an', { type: 'answer', text: right(g) }, now)
    expect(score(g.state, 'an')).toBe(before + 60)
    expect(g.state.phase).toBe('reveal')
  })

  it('a starred miss costs the value once, even when the steal is right', () => {
    let g = atPack()
    let now = g.state.deadline - 10_000
    g = act(g, 'an', { type: 'pack', values: [20, 20, 20], star: 0 }, now)
    const s0 = { an: score(g.state, 'an'), binh: score(g.state, 'binh') }
    g = act(g, 'an', { type: 'answer', text: WRONG }, now)
    expect(g.state.phase).toBe('buzz')
    expect(score(g.state, 'an')).toBe(s0.an - 20)
    expect(refuse(g, 'an', { type: 'buzz' }, now)).toBe('not_your_turn')
    g = act(g, 'binh', { type: 'buzz' }, now)
    g = act(g, 'binh', { type: 'answer', text: right(g) }, now)
    expect(score(g.state, 'binh')).toBe(s0.binh + 20)
    expect(score(g.state, 'an')).toBe(s0.an - 20)
    expect(g.state.attempts.at(-1)).toMatchObject({ username: 'binh', correct: true, delta: 20, stolen: 20 })
    // next question: a wrong steal costs the stealer half the value; a plain miss costs nothing
    ;({ g, now } = expire(g))
    const s1 = { an: score(g.state, 'an'), chi: score(g.state, 'chi') }
    g = act(g, 'an', { type: 'answer', text: WRONG }, now)
    expect(score(g.state, 'an')).toBe(s1.an)
    g = act(g, 'chi', { type: 'buzz' }, now)
    g = act(g, 'chi', { type: 'answer', text: WRONG }, now)
    expect(score(g.state, 'chi')).toBe(s1.chi - 10)
    expect(score(g.state, 'an')).toBe(s1.an)
  })

  it('an unpicked pack defaults to 20 points each; every contestant plays 3 questions, then the match ends', () => {
    let g = atPack(['an', 'binh'])
    g = expire(g).g
    expect(g.state.pack).toEqual([20, 20, 20])
    expect(g.state.question?.value).toBe(20)
    g = until(g, (s) => s.turn === 1 && s.phase === 'pick')
    g = until(g, (s) => s.phase === 'over')
    expect(g.secret.qa).toEqual({})
  })

  it('nobody can steal when the contestant is alone', () => {
    let g = until(started(['solo']).g, (s) => s.round === 'VD' && s.phase === 'pick')
    const now = g.state.deadline - 1000
    g = act(g, 'solo', { type: 'pack', values: [20, 20, 20], star: null }, now)
    g = act(g, 'solo', { type: 'answer', text: WRONG }, now)
    expect(g.state.phase).toBe('reveal')
  })
})

/** Runs the clock until the engine waits for a Khởi động or Về đích question (obstacles are served). */
function toDraw(g: OlympiaGame): { g: OlympiaGame; now: number } {
  let now = g.state.deadline
  for (let i = 0; i < 400; i++) {
    const need = needOf(g.state)
    if (need === 'KD' || need === 'VD') return { g, now }
    if (need === 'VCNV') {
      g = provideObstacle(g, [1, 2, 3, 4].map((row) => ({ ...question(), row })), now)
      continue
    }
    now = g.state.deadline + GRACE_MS
    g = advanceOnTimeout(g, T, now)
  }
  throw new Error(`no draw after ${g.state.round}/${g.state.phase}`)
}

/** Serves the next Khởi động or Về đích questions with these subjects. */
function serve(g: OlympiaGame, ...subjects: string[]): OlympiaGame {
  for (const subject of subjects) {
    const next = toDraw(g)
    g = provideQuestion(next.g, { ...question(), subject }, T, next.now)
  }
  return g
}

const wishAfter = (g: OlympiaGame) => subjectWishOf(toDraw(g).g.state)
const SIX = ['Math', 'History', 'Biology', 'Physics', 'English', 'Literature']

describe('subjects in the individual rounds', () => {
  const three = () => createOlympiaGame(['an', 'binh', 'chi'], 0)

  it('asks the first contestant to steer clear of the subjects they already had', () => {
    expect(wishAfter(three())).toEqual({ taken: [], wanted: [] })
    expect(wishAfter(serve(three(), 'Math', 'History'))).toEqual({ taken: ['Math', 'History'], wanted: [] })
  })

  it('asks later contestants for the same set of subjects', () => {
    let g = serve(three(), ...SIX)
    expect(wishAfter(g)).toEqual({ taken: [], wanted: SIX })
    g = serve(g, 'Physics', 'Math')
    expect(wishAfter(g)).toEqual({ taken: ['Physics', 'Math'], wanted: ['History', 'Biology', 'English', 'Literature'] })
  })

  it('keeps the set of the round when a contestant is given a subject outside it', () => {
    const g = serve(three(), ...SIX, 'Chemistry', 'Math', 'History', 'Biology', 'Physics', 'English')
    expect(wishAfter(g)).toEqual({ taken: [], wanted: SIX })
  })

  it('lets the next contestant complete a set the first one left unfinished', () => {
    let g = serve(three(), 'Math', 'History')
    const now = g.state.deadline - 1
    g = dropOlympiaPlayer(g, 'an', now)
    expect(wishAfter(g)).toEqual({ taken: [], wanted: ['Math', 'History'] })
    g = serve(g, 'History', 'Math')
    expect(wishAfter(g)).toEqual({ taken: ['History', 'Math'], wanted: [] })
    g = serve(g, 'Biology', 'Physics', 'English', 'Literature')
    expect(wishAfter(g)).toEqual({ taken: [], wanted: ['Math', 'History', 'Biology', 'Physics', 'English', 'Literature'] })
  })

  it('leaves the shared rounds free', () => {
    const g = until(three(), (s) => s.round === 'KD2' && s.phase === 'buzz')
    expect(subjectWishOf(g.state)).toEqual({ taken: [], wanted: [] })
    const next = serve(g, 'Math')
    expect(subjectWishOf(next.state)).toEqual({ taken: [], wanted: [] })
  })

  it('starts a new set of three in Về đích', () => {
    let g = until(three(), (s) => s.round === 'VD' && s.phase === 'intro')
    expect(wishAfter(g)).toEqual({ taken: [], wanted: [] })
    g = serve(g, 'Math', 'History', 'Biology')
    expect(wishAfter(g)).toEqual({ taken: [], wanted: ['Math', 'History', 'Biology'] })
    expect(wishAfter(serve(g, 'Biology'))).toEqual({ taken: ['Biology'], wanted: ['Math', 'History'] })
  })

  it('carries on a match saved without subjects, and refuses malformed ones', () => {
    const g = serve(three(), 'Math')
    const saved: OlympiaState = JSON.parse(JSON.stringify(g.state)) as OlympiaState
    delete saved.turnSubjects
    expect(isOlympiaState(saved)).toBe(true)
    expect(subjectWishOf(saved)).toEqual({ taken: [], wanted: [] })
    expect(subjectWishOf(serve({ state: saved, secret: g.secret }, 'History').state)).toEqual({ taken: ['History'], wanted: [] })
    expect(isOlympiaState({ ...saved, turnSubjects: 'Math' })).toBe(false)
    expect(isOlympiaState({ ...saved, turnSubjects: [null] })).toBe(false)
  })
})

describe('leaving, ranking, guards', () => {
  it('ends a two-player match when one leaves; ranks contestants still in first', () => {
    const { g, now } = started()
    const g2 = dropOlympiaPlayer(g, 'binh', now)
    expect(g2.state.phase).toBe('over')
    expect(dropOlympiaPlayer(g2, 'binh', now)).toBe(g2)
    const ranking = rankOlympia({ ...g2.state, players: [{ username: 'an', score: 0, eliminated: false }, { username: 'binh', score: 90, eliminated: true }] })
    expect(ranking.map((r) => [r.username, r.placement])).toEqual([['an', 1], ['binh', 2]])
  })

  it('times out the turn of a contestant who leaves a three-player match', () => {
    const { g, now } = started(['an', 'binh', 'chi'])
    expect(g.state.turn).toBe(0)
    const g2 = dropOlympiaPlayer(g, 'an', now)
    expect(g2.state.phase).toBe('ask')
    const next = feed(advanceOnTimeout(g2, T, now), now)
    expect(next.state.phase).toBe('reveal')
    const after = expire(next).g
    expect(after.state).toMatchObject({ phase: 'ask', turn: 1, index: 0 })
    expect(refuse(after, 'an', { type: 'answer', text: 'x' }, now)).toBe('not_your_turn')
  })

  it('skips the Về đích turn of a contestant who leaves while picking the pack', () => {
    const g = until(started(['an', 'binh', 'chi']).g, (st) => st.round === 'VD' && st.phase === 'pick')
    expect(g.state.turn).toBe(0)
    const now = g.state.deadline - 10_000
    const next = feed(advanceOnTimeout(dropOlympiaPlayer(g, 'an', now), T, now), now)
    expect(next.state).toMatchObject({ phase: 'pick', turn: 1, question: null })
  })

  it('shares placements on equal scores', () => {
    const s = createOlympiaGame(['a', 'b', 'c'], 0).state
    s.players[0]!.score = 50
    s.players[1]!.score = 80
    s.players[2]!.score = 50
    expect(rankOlympia(s).map((r) => [r.username, r.placement])).toEqual([['b', 1], ['a', 2], ['c', 2]])
  })

  it('an empty bank ends the match outside the obstacle round', () => {
    const g = createOlympiaGame(['a'], 0)
    const waiting = advanceOnTimeout(g, T, INTRO_MS + GRACE_MS)
    expect(needOf(waiting.state)).toBe('KD')
    expect(bankExhausted(waiting, 0).state.phase).toBe('over')
  })

  it('validates stored states and request bodies', () => {
    expect(isOlympiaState(createOlympiaGame(['a'], 0).state)).toBe(true)
    expect(isOlympiaState({ v: 1 })).toBe(false)
    expect(isOlympiaState(null)).toBe(false)
    expect(parseOlympiaAction({ type: 'answer', text: 5 })).toBeNull()
    expect(parseOlympiaAction({ type: 'answer', text: 'x'.repeat(1000) })).toBeNull()
    expect(parseOlympiaAction({ type: 'buzz' })).toEqual({ type: 'buzz' })
  })
})

describe('simulation', () => {
  it('plays whole matches with random intents and always reaches the end consistently', () => {
    let seed = 42
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (let match = 0; match < 25; match++) {
      const names = ['a', 'b', 'c', 'd'].slice(0, 1 + (match % 4))
      let g = started(names).g
      let steps = 0
      for (; g.state.phase !== 'over' && steps < 3000; steps++) {
        const now = g.state.deadline - 500
        const user = names[Math.floor(rnd() * names.length)]!
        const roll = rnd()
        const action: OlympiaAction =
          roll < 0.25 ? { type: 'buzz' }
            : roll < 0.4 ? { type: 'pick', row: 1 + Math.floor(rnd() * 4) }
              : roll < 0.5 ? { type: 'pack', values: [20, 30, 20], star: rnd() < 0.5 ? 1 : null }
                : { type: 'answer', text: g.state.question && rnd() < 0.5 ? right(g) : WRONG }
        const r = applyOlympiaAction(g, T, user, action, now)
        g = r.ok ? feed(r.game, now) : rnd() < 0.3 ? expire(g).g : g
        expect(g.state.seq).toBeGreaterThanOrEqual(0)
        if (g.state.phase === 'reveal') expect(g.state.answer).not.toBeNull()
      }
      expect(g.state.phase).toBe('over')
      expect(new Set(g.state.used).size).toBe(g.state.used.length)
      // the match always covers the full format: 6 per contestant + 12 + 5 obstacle tiles + 3 per contestant
      expect(g.state.used.length).toBe(names.length * KD1_QUESTIONS + KD2_QUESTIONS + 5 + names.length * 3)
    }
  })

  it('reveals for the configured time', () => {
    const { g, now } = started()
    const r = act(g, 'an', { type: 'answer', text: WRONG }, now)
    expect(r.state.deadline).toBe(now + REVEAL_MS)
  })
})
