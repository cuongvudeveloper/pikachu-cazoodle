// Rules engine of "Đường lên đỉnh Olympia" (pure: no I/O, no clock, no randomness).
//
// The match follows the show's current format (season 26 of the question bank):
//  - Khởi động, individual part: each contestant answers 6 questions alone, +10 when correct.
//  - Khởi động, shared part: 12 questions, the first buzzer answers, +10 correct / -5 wrong.
//  - Vượt chướng ngại vật: contestants take turns picking a row (then the centre tile, if the bank
//    has one); everyone answers at once, +10 for each correct answer. The bank has no obstacle
//    keyword, so the keyword guess is not played.
//  - Về đích: each contestant picks a pack of three 20- or 30-point questions and may place the
//    Ngôi sao hy vọng on one of them (doubled when correct, its value lost when wrong). After a
//    wrong or missing answer the others may buzz to steal: correct takes the value from the
//    contestant, wrong costs the stealer half the value. A 30-point question gets 5 more seconds.
//
// One addition to the show: in the two parts a contestant plays alone, no subject should come twice
// in their turn, and everyone should get the same subjects (`subjectWishOf`, honoured by the draw).
//
// State lives in two halves: the public OlympiaState (sent to every client) and the OlympiaSecret
// (answers and hidden VCNV submissions, server only). Every function takes and returns both. When
// the engine needs questions from the bank it leaves `question` null (or the VCNV rows empty);
// `needOf` tells the server what to draw, and `provideQuestion` / `provideObstacle` /
// `bankExhausted` resume the match.
import { type AnswerKey, isCorrectAnswer, letterCount } from './answer'
import type {
  DrawnQuestion,
  OlympiaAction,
  OlympiaActionError,
  OlympiaAttempt,
  OlympiaNeed,
  OlympiaPhase,
  OlympiaRound,
  OlympiaSecret,
  OlympiaSettings,
  OlympiaState,
  SubjectWish,
} from './types'

export const KD1_QUESTIONS = 6
export const KD2_QUESTIONS = 12
export const KD_CORRECT = 10
export const KD2_WRONG = -5
export const VCNV_CORRECT = 10
export const VCNV_ROWS = 4
export const VCNV_CENTER = 5
export const VD_PACK_SIZE = 3
export const VD_VALUES: ReadonlyArray<number> = [20, 30]
export const VD_30_EXTRA_MS = 5_000
export const MAX_ANSWER_LENGTH = 200

// Pacing of the screens between questions (presentation, not rules).
export const INTRO_MS = 4_000
export const REVEAL_MS = 5_000
export const PICK_MS = 20_000
/** Late intents within this window after a deadline are still accepted (network latency). */
export const GRACE_MS = 1_000

export interface OlympiaGame {
  state: OlympiaState
  secret: OlympiaSecret
}

export type OlympiaActionResult =
  | { ok: true; game: OlympiaGame }
  | { ok: false; error: OlympiaActionError }

type Timing = Pick<OlympiaSettings, 'answerSeconds' | 'buzzSeconds'>

// ---------------------------------------------------------------------------------------------
// Construction and helpers
// ---------------------------------------------------------------------------------------------

export function createOlympiaGame(usernames: string[], now: number): OlympiaGame {
  return {
    state: {
      v: 1,
      players: usernames.map((username) => ({ username, score: 0, eliminated: false })),
      round: 'KD1',
      phase: 'intro',
      deadline: now + INTRO_MS,
      seq: 0,
      turn: 0,
      index: 0,
      question: null,
      buzzer: null,
      submitted: [],
      attempts: [],
      answer: null,
      rows: [],
      pack: [],
      starAt: null,
      used: [],
      turnSubjects: usernames.map(() => []),
    },
    secret: { qa: {}, subs: {} },
  }
}

function clone(game: OlympiaGame): OlympiaGame {
  return structuredClone(game)
}

function isActive(state: OlympiaState, username: string): boolean {
  return state.players.some((p) => p.username === username && !p.eliminated)
}

function activeNames(state: OlympiaState): string[] {
  return state.players.filter((p) => !p.eliminated).map((p) => p.username)
}

/** First non-eliminated player index at or after `from`, or -1. */
function nextActive(state: OlympiaState, from: number): number {
  for (let i = from; i < state.players.length; i++) if (!state.players[i]!.eliminated) return i
  return -1
}

/** Next non-eliminated player after `from`, wrapping around; -1 when nobody is left. */
function nextActiveWrap(state: OlympiaState, from: number): number {
  const n = state.players.length
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n
    if (!state.players[i]!.eliminated) return i
  }
  return -1
}

function addScore(state: OlympiaState, username: string, delta: number): void {
  const p = state.players.find((x) => x.username === username)
  if (p) p.score += delta
}

function mainName(state: OlympiaState): string {
  return state.players[state.turn]?.username ?? ''
}

function setPhase(game: OlympiaGame, phase: OlympiaPhase, deadline: number): void {
  game.state.phase = phase
  game.state.deadline = deadline
}

function clearQuestion(game: OlympiaGame): void {
  const s = game.state
  s.question = null
  s.buzzer = null
  s.submitted = []
  s.attempts = []
  s.answer = null
  game.secret.subs = {}
}

function answerOf(game: OlympiaGame): string {
  const q = game.state.question
  const qa = q && Object.hasOwn(game.secret.qa, String(q.id)) ? game.secret.qa[String(q.id)] : undefined
  return qa?.a ?? ''
}

function keyOf(game: OlympiaGame): AnswerKey {
  const q = game.state.question
  const qa = q && Object.hasOwn(game.secret.qa, String(q.id)) ? game.secret.qa[String(q.id)] : undefined
  return { answer: qa?.a ?? '', accepted: qa?.acc, keywords: qa?.kw }
}

function grade(game: OlympiaGame, text: string): boolean {
  return isCorrectAnswer(text, keyOf(game))
}

function finish(game: OlympiaGame): void {
  clearQuestion(game)
  game.state.rows = []
  game.state.pack = []
  game.state.starAt = null
  game.secret.qa = {}
  setPhase(game, 'over', 0)
}

function startIntro(game: OlympiaGame, round: OlympiaRound, now: number): void {
  const s = game.state
  clearQuestion(game)
  s.round = round
  s.index = 0
  s.turn = 0
  s.rows = []
  s.pack = []
  s.starAt = null
  s.turnSubjects = s.players.map(() => [])
  setPhase(game, 'intro', now + INTRO_MS)
}

/** Waits for the next question of the bank (see needOf). */
function awaitQuestion(game: OlympiaGame, phase: 'ask' | 'buzz', now: number): void {
  clearQuestion(game)
  setPhase(game, phase, now)
}

// ---------------------------------------------------------------------------------------------
// Bank hand-off
// ---------------------------------------------------------------------------------------------

/** What the server must draw from the bank before the match can go on, if anything. */
export function needOf(state: OlympiaState): OlympiaNeed | null {
  if (state.phase === 'over' || state.phase === 'intro') return null
  if (state.round === 'VCNV') return state.phase === 'pick' && state.rows.length === 0 ? 'VCNV' : null
  if (state.question !== null) return null
  if (state.round === 'KD1' && state.phase === 'ask') return 'KD'
  if (state.round === 'KD2' && state.phase === 'buzz') return 'KD'
  if (state.round === 'VD' && state.phase === 'ask') return 'VD'
  return null
}

/** Questions of one contestant's own turn in the current part; 0 when the part is shared. */
function turnSize(round: OlympiaRound): number {
  if (round === 'KD1') return KD1_QUESTIONS
  return round === 'VD' ? VD_PACK_SIZE : 0
}

/**
 * What the subject of the next question should be. In a part played in turns, the contestant on
 * stage should not get a subject twice, and should get the subjects of the round: the first
 * distinct ones asked in it, as many as a turn has questions. Shared parts are free.
 */
export function subjectWishOf(state: OlympiaState): SubjectWish {
  const size = turnSize(state.round)
  if (size === 0) return { taken: [], wanted: [] }
  const turns = state.turnSubjects ?? []
  const taken = [...(turns[state.turn] ?? [])]
  // Seats play in order, so flattening by seat keeps the order the subjects came up in.
  const roundSet = [...new Set(turns.flat())].slice(0, size)
  return { taken, wanted: roundSet.filter((subject) => !taken.includes(subject)) }
}

function noteSubject(state: OlympiaState, subject: string): void {
  if (turnSize(state.round) === 0) return
  const turns = state.players.map((_, i) => state.turnSubjects?.[i] ?? [])
  turns[state.turn]?.push(subject)
  state.turnSubjects = turns
}

/** Shows a freshly drawn KD/VD question. */
export function provideQuestion(game: OlympiaGame, q: DrawnQuestion, settings: Timing, now: number): OlympiaGame {
  const g = clone(game)
  const s = g.state
  s.used.push(q.id)
  g.secret.qa[String(q.id)] = { q: q.question, a: q.answer, s: q.subject, acc: q.accepted, kw: q.keywords }
  s.question = { id: q.id, subject: q.subject, text: q.question }
  noteSubject(s, q.subject)
  if (s.round === 'KD2') {
    setPhase(g, 'buzz', now + settings.buzzSeconds * 1000)
  } else if (s.round === 'VD') {
    const value = s.pack[s.index] ?? VD_VALUES[0]!
    s.question.value = value
    s.question.star = s.starAt === s.index
    setPhase(g, 'ask', now + settings.answerSeconds * 1000 + (value === 30 ? VD_30_EXTRA_MS : 0))
  } else {
    setPhase(g, 'ask', now + settings.answerSeconds * 1000)
  }
  s.seq++
  return g
}

/** Lays out the VCNV obstacle (rows 1-4 and, when present, the centre tile 5). */
export function provideObstacle(game: OlympiaGame, rows: Array<DrawnQuestion & { row: number }>, now: number): OlympiaGame {
  const g = clone(game)
  const s = g.state
  const sorted = [...rows].sort((a, b) => a.row - b.row)
  for (const r of sorted) {
    s.used.push(r.id)
    g.secret.qa[String(r.id)] = { q: r.question, a: r.answer, s: r.subject, acc: r.accepted, kw: r.keywords }
  }
  s.rows = sorted.map((r) => ({ row: r.row, id: r.id, letters: letterCount(r.answer), status: 'hidden' as const }))
  s.turn = Math.max(0, nextActive(s, 0))
  setPhase(g, 'pick', now + PICK_MS)
  s.seq++
  return g
}

/** The bank had nothing to give: VCNV is skipped, any other round ends the match. */
export function bankExhausted(game: OlympiaGame, now: number): OlympiaGame {
  const g = clone(game)
  if (g.state.round === 'VCNV') startVd(g, now)
  else finish(g)
  g.state.seq++
  return g
}

// ---------------------------------------------------------------------------------------------
// Round flow
// ---------------------------------------------------------------------------------------------

function startVd(game: OlympiaGame, now: number): void {
  startIntro(game, 'VD', now)
}

function reveal(game: OlympiaGame, now: number): void {
  const s = game.state
  s.answer = answerOf(game) || null
  if (s.round === 'VCNV' && s.question?.row !== undefined) {
    const row = s.rows.find((r) => r.row === s.question!.row)
    if (row) {
      row.status = s.attempts.some((a) => a.correct) ? 'open' : 'closed'
      row.answer = s.answer ?? ''
    }
  }
  if (s.question) delete game.secret.qa[String(s.question.id)]
  game.secret.subs = {}
  s.buzzer = null
  setPhase(game, 'reveal', now + REVEAL_MS)
}

function startPick(game: OlympiaGame, now: number): void {
  clearQuestion(game)
  setPhase(game, 'pick', now + PICK_MS)
}

function askRow(game: OlympiaGame, row: number, settings: Timing, now: number): void {
  const s = game.state
  const r = s.rows.find((x) => x.row === row)
  const qa = r && Object.hasOwn(game.secret.qa, String(r.id)) ? game.secret.qa[String(r.id)] : undefined
  clearQuestion(game)
  if (!r || !qa) {
    if (r) r.status = 'closed'
    return
  }
  s.question = { id: r.id, subject: qa.s, text: qa.q, row }
  setPhase(game, 'ask', now + settings.answerSeconds * 1000)
}

/** Grades every hidden VCNV answer of the current row. */
function gradeRow(game: OlympiaGame): void {
  const s = game.state
  s.attempts = []
  for (const p of s.players) {
    if (p.eliminated) continue
    // Own keys only: a username such as "constructor" must not read Object.prototype.
    const sub = Object.hasOwn(game.secret.subs, p.username) ? game.secret.subs[p.username] : undefined
    const text = typeof sub === 'string' ? sub : ''
    const correct = text !== '' && grade(game, text)
    const delta = correct ? VCNV_CORRECT : 0
    p.score += delta
    s.attempts.push({ username: p.username, text, correct, delta })
  }
}

/** VD: the contestant missed; the others may buzz to steal (if anybody is left to). */
function openSteal(game: OlympiaGame, settings: Timing, now: number): void {
  const s = game.state
  const others = activeNames(s).filter((n) => n !== mainName(s))
  if (others.length === 0) return reveal(game, now)
  s.buzzer = null
  setPhase(game, 'buzz', now + settings.buzzSeconds * 1000)
}

function vdMainAttempt(game: OlympiaGame, text: string, settings: Timing, now: number): void {
  const s = game.state
  const q = s.question!
  const value = q.value ?? 20
  const correct = text !== '' && grade(game, text)
  const delta = correct ? (q.star ? value * 2 : value) : q.star ? -value : 0
  addScore(s, mainName(s), delta)
  s.attempts.push({ username: mainName(s), text, correct, delta })
  if (correct) reveal(game, now)
  else openSteal(game, settings, now)
}

function vdStealAttempt(game: OlympiaGame, username: string, text: string, now: number): void {
  const s = game.state
  const value = s.question?.value ?? 20
  const correct = text !== '' && grade(game, text)
  if (correct) {
    addScore(s, username, value)
    // The contestant loses the value once: a starred miss has already cost it.
    if (!s.question?.star) addScore(s, mainName(s), -value)
    s.attempts.push({ username, text, correct, delta: value, stolen: value })
  } else {
    const delta = -Math.floor(value / 2)
    addScore(s, username, delta)
    s.attempts.push({ username, text, correct, delta })
  }
  reveal(game, now)
}

function kd2Attempt(game: OlympiaGame, username: string, text: string, now: number): void {
  const correct = text !== '' && grade(game, text)
  const delta = correct ? KD_CORRECT : KD2_WRONG
  addScore(game.state, username, delta)
  game.state.attempts.push({ username, text, correct, delta })
  reveal(game, now)
}

function startVdPack(game: OlympiaGame, now: number): void {
  const s = game.state
  s.pack = []
  s.starAt = null
  s.index = 0
  startPick(game, now)
}

/** After a reveal: the next question, contestant or round. */
function afterReveal(game: OlympiaGame, settings: Timing, now: number): void {
  const s = game.state
  switch (s.round) {
    case 'KD1': {
      s.index++
      if (s.index < KD1_QUESTIONS && !s.players[s.turn]?.eliminated) return awaitQuestion(game, 'ask', now)
      const next = nextActive(s, s.turn + 1)
      if (next < 0) return startIntro(game, 'KD2', now)
      s.turn = next
      s.index = 0
      return awaitQuestion(game, 'ask', now)
    }
    case 'KD2': {
      s.index++
      if (s.index < KD2_QUESTIONS) return awaitQuestion(game, 'buzz', now)
      return startIntro(game, 'VCNV', now)
    }
    case 'VCNV': {
      s.index++
      const rowsLeft = s.rows.some((r) => r.row <= VCNV_ROWS && r.status === 'hidden')
      if (rowsLeft) {
        const next = nextActiveWrap(s, s.turn)
        if (next < 0) return finish(game)
        s.turn = next
        return startPick(game, now)
      }
      const center = s.rows.find((r) => r.row === VCNV_CENTER && r.status === 'hidden')
      if (center) {
        askRow(game, center.row, settings, now)
        if (s.phase !== 'ask') startVd(game, now)
        return
      }
      return startVd(game, now)
    }
    case 'VD': {
      s.index++
      if (s.index < VD_PACK_SIZE && !s.players[s.turn]?.eliminated) return awaitQuestion(game, 'ask', now)
      const next = nextActive(s, s.turn + 1)
      if (next < 0) return finish(game)
      s.turn = next
      return startVdPack(game, now)
    }
  }
}

/** One timeout transition. */
function advance(game: OlympiaGame, settings: Timing, now: number): void {
  const s = game.state
  switch (s.phase) {
    case 'intro': {
      const first = nextActive(s, 0)
      if (first < 0) return finish(game)
      s.turn = first
      if (s.round === 'KD1') return awaitQuestion(game, 'ask', now)
      if (s.round === 'KD2') return awaitQuestion(game, 'buzz', now)
      if (s.round === 'VCNV') return startPick(game, now)
      return startVdPack(game, now)
    }
    case 'pick': {
      if (s.round === 'VCNV') {
        const hidden = s.rows.filter((r) => r.status === 'hidden')
        const row = hidden.find((r) => r.row <= VCNV_ROWS) ?? hidden[0]
        if (!row) return startVd(game, now)
        askRow(game, row.row, settings, now)
        if ((s.phase as OlympiaPhase) !== 'ask') afterReveal(game, settings, now) // the row could not be asked: move on
        return
      }
      if (s.players[s.turn]?.eliminated) {
        // The contestant left while picking: their turn is over, nobody plays their pack.
        const next = nextActive(s, s.turn + 1)
        if (next < 0) return finish(game)
        s.turn = next
        return startVdPack(game, now)
      }
      s.pack = Array.from({ length: VD_PACK_SIZE }, () => VD_VALUES[0]!)
      s.starAt = null
      s.index = 0
      return awaitQuestion(game, 'ask', now)
    }
    case 'ask': {
      if (s.round === 'VCNV') {
        gradeRow(game)
        return reveal(game, now)
      }
      if (s.round === 'VD') return vdMainAttempt(game, '', settings, now)
      s.attempts.push({ username: mainName(s), text: '', correct: false, delta: 0 })
      return reveal(game, now)
    }
    case 'buzz':
      return reveal(game, now)
    case 'answer': {
      const who = s.buzzer ?? ''
      if (s.round === 'VD') return vdStealAttempt(game, who, '', now)
      return kd2Attempt(game, who, '', now)
    }
    case 'reveal':
      return afterReveal(game, settings, now)
    case 'over':
      return
  }
}

/**
 * Applies every timeout that is due (deadline + GRACE_MS <= now). Stops when the match waits for
 * the bank (needOf) or for the players.
 */
export function advanceOnTimeout(game: OlympiaGame, settings: Timing, now: number): OlympiaGame {
  if (game.state.phase === 'over' || needOf(game.state) || now < game.state.deadline + GRACE_MS) return game
  const g = clone(game)
  for (let i = 0; i < 64; i++) {
    if (g.state.phase === 'over' || needOf(g.state) || now < g.state.deadline + GRACE_MS) break
    advance(g, settings, now)
    g.state.seq++
  }
  return g
}

// ---------------------------------------------------------------------------------------------
// Player intents
// ---------------------------------------------------------------------------------------------

function isOpen(state: OlympiaState, now: number): boolean {
  return now < state.deadline + GRACE_MS
}

export function applyOlympiaAction(game: OlympiaGame, settings: Timing, username: string, action: OlympiaAction, now: number): OlympiaActionResult {
  const s0 = game.state
  if (s0.phase === 'over') return { ok: false, error: 'game_over' }
  if (!isActive(s0, username)) return { ok: false, error: 'not_your_turn' }
  if (!isOpen(s0, now) || needOf(s0)) return { ok: false, error: 'wrong_phase' }
  const g = clone(game)
  const s = g.state
  const isMain = mainName(s) === username

  switch (action.type) {
    case 'answer': {
      const text = action.text.trim().slice(0, MAX_ANSWER_LENGTH)
      if (!text) return { ok: false, error: 'invalid_action' }
      if (s.phase === 'ask' && s.round === 'VCNV') {
        g.secret.subs[username] = text
        if (!s.submitted.includes(username)) s.submitted.push(username)
        if (activeNames(s).every((n) => s.submitted.includes(n))) {
          gradeRow(g)
          reveal(g, now)
        }
        break
      }
      if (s.phase === 'ask' && (s.round === 'KD1' || s.round === 'VD')) {
        if (!isMain) return { ok: false, error: 'not_your_turn' }
        if (s.round === 'VD') {
          vdMainAttempt(g, text, settings, now)
        } else {
          const correct = grade(g, text)
          const delta = correct ? KD_CORRECT : 0
          addScore(s, username, delta)
          s.attempts.push({ username, text, correct, delta })
          reveal(g, now)
        }
        break
      }
      if (s.phase === 'answer') {
        if (s.buzzer !== username) return { ok: false, error: 'not_your_turn' }
        if (s.round === 'VD') vdStealAttempt(g, username, text, now)
        else kd2Attempt(g, username, text, now)
        break
      }
      return { ok: false, error: 'wrong_phase' }
    }
    case 'buzz': {
      if (s.phase !== 'buzz' || !s.question) return { ok: false, error: 'wrong_phase' }
      if (s.round === 'VD' && isMain) return { ok: false, error: 'not_your_turn' }
      s.buzzer = username
      setPhase(g, 'answer', now + settings.answerSeconds * 1000)
      break
    }
    case 'pick': {
      if (s.phase !== 'pick' || s.round !== 'VCNV') return { ok: false, error: 'wrong_phase' }
      if (!isMain) return { ok: false, error: 'not_your_turn' }
      const row = s.rows.find((r) => r.row === action.row)
      if (!row || row.status !== 'hidden' || row.row > VCNV_ROWS) return { ok: false, error: 'invalid_action' }
      askRow(g, row.row, settings, now)
      if ((s.phase as OlympiaPhase) !== 'ask') afterReveal(g, settings, now)
      break
    }
    case 'pack': {
      if (s.phase !== 'pick' || s.round !== 'VD') return { ok: false, error: 'wrong_phase' }
      if (!isMain) return { ok: false, error: 'not_your_turn' }
      s.pack = [...action.values]
      s.starAt = action.star
      s.index = 0
      awaitQuestion(g, 'ask', now)
      break
    }
  }
  s.seq++
  return { ok: true, game: g }
}

/** A contestant leaves (forfeit or deleted account). Their pending turn times out at once. */
export function dropOlympiaPlayer(game: OlympiaGame, username: string, now: number): OlympiaGame {
  const p = game.state.players.find((x) => x.username === username)
  if (!p || p.eliminated || game.state.phase === 'over') return game
  const g = clone(game)
  const s = g.state
  s.players.find((x) => x.username === username)!.eliminated = true
  const left = activeNames(s).length
  if (left === 0 || (s.players.length >= 2 && left <= 1)) {
    finish(g)
  } else {
    delete g.secret.subs[username]
    s.submitted = s.submitted.filter((n) => n !== username)
    // KD1/VD: the contestant answering or picking their pack; VCNV: the chooser picking a row.
    const onStage = mainName(s) === username && (s.phase === 'pick' || (s.phase === 'ask' && (s.round === 'KD1' || s.round === 'VD')))
    const involved = onStage || s.buzzer === username
    if (s.round === 'VCNV' && s.phase === 'ask' && activeNames(s).every((n) => s.submitted.includes(n))) {
      s.deadline = Math.min(s.deadline, now - GRACE_MS)
    } else if (involved) {
      s.deadline = Math.min(s.deadline, now - GRACE_MS)
    }
  }
  s.seq++
  return g
}

export function isOlympiaOver(state: OlympiaState): boolean {
  return state.phase === 'over'
}

// ---------------------------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------------------------

export interface OlympiaRanking {
  username: string
  placement: number
  score: number
  eliminated: boolean
}

/** Contestants still in the match first, then by score; equal scores share a placement. */
export function rankOlympia(state: OlympiaState): OlympiaRanking[] {
  const out: OlympiaRanking[] = []
  for (const group of [state.players.filter((p) => !p.eliminated), state.players.filter((p) => p.eliminated)]) {
    const sorted = [...group].sort((a, b) => b.score - a.score)
    const base = out.length
    sorted.forEach((p, i) => {
      const placement = i > 0 && sorted[i - 1]!.score === p.score ? out[out.length - 1]!.placement : base + i + 1
      out.push({ username: p.username, placement, score: p.score, eliminated: p.eliminated })
    })
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Runtime guards (stored JSON and request bodies are untrusted)
// ---------------------------------------------------------------------------------------------

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

const ROUNDS: ReadonlyArray<string> = ['KD1', 'KD2', 'VCNV', 'VD']
const PHASES: ReadonlyArray<string> = ['intro', 'pick', 'ask', 'buzz', 'answer', 'reveal', 'over']

export function isOlympiaState(v: unknown): v is OlympiaState {
  return (
    isObject(v) &&
    v.v === 1 &&
    Array.isArray(v.players) &&
    v.players.every((p) => isObject(p) && typeof p.username === 'string' && typeof p.score === 'number' && typeof p.eliminated === 'boolean') &&
    typeof v.round === 'string' && ROUNDS.includes(v.round) &&
    typeof v.phase === 'string' && PHASES.includes(v.phase) &&
    typeof v.deadline === 'number' &&
    typeof v.seq === 'number' &&
    typeof v.turn === 'number' &&
    typeof v.index === 'number' &&
    Array.isArray(v.rows) &&
    Array.isArray(v.attempts) &&
    Array.isArray(v.submitted) &&
    Array.isArray(v.pack) &&
    Array.isArray(v.used) &&
    (v.turnSubjects === undefined || (Array.isArray(v.turnSubjects) && v.turnSubjects.every((t) => Array.isArray(t))))
  )
}

export function readOlympiaSecret(v: unknown): OlympiaSecret {
  const qa: OlympiaSecret['qa'] = {}
  const subs: OlympiaSecret['subs'] = {}
  if (isObject(v)) {
    if (isObject(v.qa)) {
      for (const [k, e] of Object.entries(v.qa)) {
        if (isObject(e) && typeof e.q === 'string' && typeof e.a === 'string' && typeof e.s === 'string') {
          const entry: OlympiaSecret['qa'][string] = { q: e.q, a: e.a, s: e.s }
          if (typeof e.acc === 'string') entry.acc = e.acc
          if (typeof e.kw === 'string') entry.kw = e.kw
          qa[k] = entry
        }
      }
    }
    if (isObject(v.subs)) {
      for (const [k, t] of Object.entries(v.subs)) if (typeof t === 'string') subs[k] = t
    }
  }
  return { qa, subs }
}

/** Validates a request body; null when malformed. */
export function parseOlympiaAction(body: unknown): OlympiaAction | null {
  if (!isObject(body)) return null
  switch (body.type) {
    case 'answer':
      return typeof body.text === 'string' && body.text.length <= MAX_ANSWER_LENGTH * 2 ? { type: 'answer', text: body.text } : null
    case 'buzz':
      return { type: 'buzz' }
    case 'pick':
      return typeof body.row === 'number' && Number.isInteger(body.row) && body.row >= 1 && body.row <= VCNV_ROWS ? { type: 'pick', row: body.row } : null
    case 'pack': {
      const values = body.values
      const star = body.star ?? null
      if (!Array.isArray(values) || values.length !== VD_PACK_SIZE || !values.every((x) => typeof x === 'number' && VD_VALUES.includes(x))) return null
      if (star !== null && !(typeof star === 'number' && Number.isInteger(star) && star >= 0 && star < VD_PACK_SIZE)) return null
      return { type: 'pack', values: values as number[], star: star as number | null }
    }
    default:
      return null
  }
}

/** Attempts and score changes of one question, for the client's announcements. */
export type { OlympiaAttempt }
