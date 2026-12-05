// Types of "Đường lên đỉnh Olympia": per-room settings, the public game state, player intents and
// the server-only secret. The rules live in ./engine.ts.
import type { GameSettings } from '../types'

export type OlympiaSettings = GameSettings & {
  /** Seconds to type an answer (not a rule of the show: typing replaces speaking). */
  answerSeconds: number
  /** Seconds the buzzer stays open (Khởi động shared part, Về đích steals). */
  buzzSeconds: number
  /** Cosmetic backdrop of the 3D stage (same themes as the Ludo table). */
  scene: string
}

/**
 * Parts of the match, in order:
 *  KD1  Khởi động, individual part: 6 questions per contestant, only them answering.
 *  KD2  Khởi động, shared part: 12 buzzer questions.
 *  VCNV Vượt chướng ngại vật: contestants pick the rows, everyone answers each row at once.
 *  VD   Về đích: each contestant picks a pack of three 20/30-point questions, others may steal.
 */
export type OlympiaRound = 'KD1' | 'KD2' | 'VCNV' | 'VD'

/**
 *  intro   round title card
 *  pick    VCNV: the chooser picks a row; VD: the contestant picks their pack
 *  ask     question shown; KD1/VD: the contestant answers; VCNV: everyone answers
 *  buzz    KD2: anyone may buzz; VD: the others may buzz to steal
 *  answer  the buzzer answers
 *  reveal  the answer and every attempt are shown
 *  over    match finished
 */
export type OlympiaPhase = 'intro' | 'pick' | 'ask' | 'buzz' | 'answer' | 'reveal' | 'over'

export interface OlympiaPlayer {
  username: string
  score: number
  eliminated: boolean
}

export interface OlympiaQuestion {
  /** olympia_questions.id */
  id: number
  subject: string
  text: string
  /** VD: points at stake (20 or 30). */
  value?: number
  /** VD: Ngôi sao hy vọng placed on this question. */
  star?: boolean
  /** VCNV: row number (1-4) or 5 for the centre tile. */
  row?: number
}

export interface OlympiaRow {
  /** 1-4 for the rows, 5 for the centre tile. */
  row: number
  /** olympia_questions.id */
  id: number
  /** Answer length without spaces (the tiles drawn on the board). */
  letters: number
  status: 'hidden' | 'open' | 'closed'
  /** Filled once the row has been played. */
  answer?: string
}

export interface OlympiaAttempt {
  username: string
  /** Typed text; empty when the time ran out. */
  text: string
  correct: boolean
  /** Points won or lost by this attempt. */
  delta: number
  /** VD: points the main contestant lost to a successful steal. */
  stolen?: number
}

export interface OlympiaState {
  v: 1
  players: OlympiaPlayer[]
  round: OlympiaRound
  phase: OlympiaPhase
  /** Epoch ms at which the phase times out. */
  deadline: number
  /** Increments on every change (accepted action or timeout). */
  seq: number
  /** KD1/VD: index of the contestant on stage; VCNV: index of the chooser. */
  turn: number
  /** Question number within the current part (0-based). */
  index: number
  question: OlympiaQuestion | null
  /** Buzzer holder (KD2 answer phase, VD steal). */
  buzzer: string | null
  /** VCNV: who has already submitted an answer to the current row. */
  submitted: string[]
  /** Attempts on the current question, in order. */
  attempts: OlympiaAttempt[]
  /** Correct answer, set in the reveal phase only. */
  answer: string | null
  /** VCNV obstacle (empty outside the round). */
  rows: OlympiaRow[]
  /** VD: the contestant's pack (points of their three questions) and the starred question. */
  pack: number[]
  starAt: number | null
  /** Question ids already drawn in this match. */
  used: number[]
  /** KD1/VD: subjects each contestant (by seat index) was asked in this round. Absent in older saves. */
  turnSubjects?: string[][]
}

/** Server-only data stored in rooms.secret_json. */
export interface OlympiaSecret {
  /** Questions drawn but not public yet, and the current one: subject, text and answer by id. */
  /** acc / kw: raw accepted_answers and required_keywords (absent in games saved before them). */
  qa: Record<string, { q: string; a: string; s: string; acc?: string; kw?: string }>
  /** VCNV: hidden answers of the current row by username. */
  subs: Record<string, string>
}

export type OlympiaAction =
  | { type: 'answer'; text: string }
  | { type: 'buzz' }
  | { type: 'pick'; row: number }
  | { type: 'pack'; values: number[]; star: number | null }

export type OlympiaActionError = 'invalid_action' | 'wrong_phase' | 'not_your_turn' | 'game_over'

/** A question the server drew from the bank. */
export interface DrawnQuestion {
  id: number
  subject: string
  question: string
  answer: string
  /** Raw accepted_answers: "|"-separated A-Z0-9 forms; empty means the normalized answer. */
  accepted?: string
  /** Raw required_keywords: ";"-separated groups of "|"-separated alternatives; may be empty. */
  keywords?: string
}

/** The subjects a Khởi động or Về đích draw should steer around (see subjectWishOf). */
export interface SubjectWish {
  /** Already asked to the contestant on stage in this round: to be avoided. */
  taken: string[]
  /** Asked to others in this round and not yet to this contestant: to be preferred. */
  wanted: string[]
}

/** What the engine needs from the question bank before it can continue. */
export type OlympiaNeed = 'KD' | 'VD' | 'VCNV'
