// Headless, deterministic Pikachu game state machine. It reproduces the flow of the original
// client (pikachu.js at commit 1295f1f) exactly: the web UI only renders the state, forwards
// input and plays the cues listed in the returned events. Randomness is injected, time is fed in
// through tick(), nothing here touches the DOM, timers or the network.
//
// Typical UI loop:
//   const g = new PikachuGame({ mode, settings, rng, boardSize, boards, best })
//   render(g.newGame())                         // events -> sounds / toasts / modals
//   onTap(i, j):   events = g.pick(i, j)        // a 'match' event => draw the path, then
//                  setTimeout(() => g.resolveMatch(), 200)
//   every ~250 ms: g.tick(secondsSinceLastTick) // 0 while paused: the UI owns the wall clock
//   'level_cleared' => show the modal, on its button call g.continueToNextLevel()
//   modal / hidden tab: g.pause() ... g.resume()
import {
  checkPath,
  findCheat,
  fixMatrix,
  generateBoard,
  isEnd,
  repairMatrix,
} from './engine'
import type { BoardSize, Point, Rng } from './engine'
import { PIKACHU_LEVELS } from './board'
import type { PikachuProgress } from './progress'
import { DEFAULT_PIKACHU_SETTINGS } from './settings'
import type { PikachuSettings } from './settings'

export type PikachuMode = 'solo' | 'room'
export type SoundCue = 'select' | 'match' | 'wrong' | 'start' | 'lose'
/** 'cleared' = solo finished level 10; 'time_up' = level clock ran out; 'no_shuffles' = deadlock without lives. */
export type GameOverReason = 'cleared' | 'time_up' | 'no_shuffles'

export interface Cell {
  i: number
  j: number
}

/** What the UI should react to. Vietnamese `toast` messages are the original texts. */
export type PikachuEvent =
  | { type: 'sound'; cue: SoundCue }
  | { type: 'toast'; message: string }
  /** First tile selected (also after a failed pair: the touched tile becomes the selection). */
  | { type: 'select'; cell: Cell }
  | { type: 'deselect' }
  /** Pair joined: draw `path` (legacy order, end first), hide both tiles, call resolveMatch() after 200 ms. */
  | { type: 'match'; a: Cell; b: Cell; path: Point[] }
  /** Highlight the two tiles of a hint for ~1.2 s. */
  | { type: 'hint'; a: Cell; b: Cell }
  /** The remaining tiles were repositioned (manual shuffle or automatic deadlock repair). */
  | { type: 'shuffle'; auto: boolean }
  /** A level (re)started: rebuild the board view from the snapshot. */
  | { type: 'level_start'; level: number }
  /** Level cleared; `level` is the level just finished. Show the modal, then continueToNextLevel(). */
  | { type: 'level_cleared'; level: number; bonus: number; score: number }
  | { type: 'game_over'; reason: GameOverReason; score: number; level: number }

export interface PikachuGameOptions {
  mode: PikachuMode
  settings: PikachuSettings
  rng: Rng
  boardSize: BoardSize
  /** Room boards (generateMatchBoards): level n uses boards[n - 1] while available, else random. */
  boards?: number[][][]
  /** Personal best carried in by the UI (e.g. from localStorage). */
  best?: number
}

export interface PikachuSnapshot {
  mode: PikachuMode
  level: number
  /** Shuffle lives left. */
  blood: number
  score: number
  best: number
  hintsLeft: number
  hintLimit: number
  remainPairs: number
  levelPairs: number
  pairsDone: number
  levelAwarded: number
  timeLimit: number
  timeLeft: number
  /** Copy of the live matrix, (cols + 2) x (rows + 2); null before newGame(). */
  mat: number[][] | null
  firstSel: Cell | null
  busy: boolean
  gameOver: boolean
  gameOverReason: GameOverReason | null
  /** True while the "level cleared" modal waits for continueToNextLevel(). */
  awaitingContinue: boolean
  /** True while the level clock advances on tick(). */
  clockRunning: boolean
  cols: number
  rows: number
}

function sound(cue: SoundCue): PikachuEvent {
  return { type: 'sound', cue }
}

function toast(message: string): PikachuEvent {
  return { type: 'toast', message }
}

export class PikachuGame {
  private readonly mode: PikachuMode
  private readonly settings: PikachuSettings
  private readonly rng: Rng
  private readonly boards: number[][][] | null

  private _cols: number
  private _rows: number
  private _mat: number[][] | null = null
  private _level = 1
  private _blood: number
  private _score = 0
  private _best: number
  private _hintsLeft: number
  private _remainPairs = 0
  private _levelPairs = 0
  private _pairsDone = 0
  private _levelAwarded = 0
  private _timeLimit = 0
  private _timeLeft = 0
  private _firstSel: Cell | null = null
  private _busy = false
  private _gameOver = false
  private _reason: GameOverReason | null = null
  private _awaitingContinue = false
  private _clockOn = false

  constructor(options: PikachuGameOptions) {
    this.mode = options.mode
    this.settings = { ...DEFAULT_PIKACHU_SETTINGS, ...options.settings }
    this.rng = options.rng
    this._cols = options.boardSize.cols
    this._rows = options.boardSize.rows
    this.boards = options.boards && options.boards.length > 0 ? options.boards : null
    this._best = Number.isFinite(options.best) ? (options.best as number) : 0
    this._blood = this.settings.shuffleLimit
    this._hintsLeft = this.settings.hintLimit
  }

  // ---- state ---------------------------------------------------------------------------------

  get cols(): number { return this._cols }
  get rows(): number { return this._rows }
  get level(): number { return this._level }
  get blood(): number { return this._blood }
  get score(): number { return this._score }
  get best(): number { return this._best }
  get hintsLeft(): number { return this._hintsLeft }
  get remainPairs(): number { return this._remainPairs }
  get levelPairs(): number { return this._levelPairs }
  get pairsDone(): number { return this._pairsDone }
  get levelAwarded(): number { return this._levelAwarded }
  get timeLimit(): number { return this._timeLimit }
  get timeLeft(): number { return this._timeLeft }
  /** The live matrix (read only for callers; use snapshot() for a copy). */
  get mat(): number[][] | null { return this._mat }
  get firstSel(): Cell | null { return this._firstSel }
  get busy(): boolean { return this._busy }
  get gameOver(): boolean { return this._gameOver }
  get gameOverReason(): GameOverReason | null { return this._reason }
  get awaitingContinue(): boolean { return this._awaitingContinue }
  get clockRunning(): boolean { return this._clockOn }

  snapshot(): PikachuSnapshot {
    return {
      mode: this.mode,
      level: this._level,
      blood: this._blood,
      score: this._score,
      best: this._best,
      hintsLeft: this._hintsLeft,
      hintLimit: this.settings.hintLimit,
      remainPairs: this._remainPairs,
      levelPairs: this._levelPairs,
      pairsDone: this._pairsDone,
      levelAwarded: this._levelAwarded,
      timeLimit: this._timeLimit,
      timeLeft: this._timeLeft,
      mat: this._mat ? this._mat.map((col) => col.slice()) : null,
      firstSel: this._firstSel ? { ...this._firstSel } : null,
      busy: this._busy,
      gameOver: this._gameOver,
      gameOverReason: this._reason,
      awaitingContinue: this._awaitingContinue,
      clockRunning: this._clockOn,
      cols: this._cols,
      rows: this._rows,
    }
  }

  // ---- lifecycle -----------------------------------------------------------------------------

  /** Legacy newGame(): level 1, full lives and hints, score 0, then the first level. */
  newGame(): PikachuEvent[] {
    this._level = 1
    this._blood = this.settings.shuffleLimit
    this._score = 0
    this._gameOver = false
    this._reason = null
    this._awaitingContinue = false
    this._hintsLeft = this.settings.hintLimit
    return [sound('start'), ...this.startLevel()]
  }

  /** Legacy startLevel(): fresh board for the current level and a full level clock. */
  startLevel(): PikachuEvent[] {
    this._mat = this.levelBoard(this._level)
    this._remainPairs = (this._cols * this._rows) / 2
    this._levelPairs = this._remainPairs
    this._pairsDone = 0
    this._levelAwarded = 0
    this._busy = false
    this._firstSel = null
    this._awaitingContinue = false
    this._timeLimit = this._cols * this._rows * this.settings.secPerPiece
    this._timeLeft = this._timeLimit
    this._clockOn = true
    return [{ type: 'level_start', level: this._level }]
  }

  /** Legacy "Bàn tiếp theo" button after a cleared level. */
  continueToNextLevel(): PikachuEvent[] {
    if (!this._awaitingContinue || this._gameOver) return []
    return this.startLevel()
  }

  /**
   * Legacy setSizeMode(): switch the board size and restart the CURRENT level (score, level, lives
   * and hints are kept). Ignored in room mode (fixed size), mid-match animation, after game over
   * or while the level-cleared modal is open.
   */
  resize(cols: number, rows: number): PikachuEvent[] {
    if (this.mode === 'room' || this._busy || this._gameOver || this._awaitingContinue) return []
    this._cols = cols
    this._rows = rows
    return this.startLevel()
  }

  pause(): void {
    this._clockOn = false
  }

  /** Restarts the clock unless the game is over or the level-cleared modal is open. */
  resume(): void {
    if (!this._gameOver && !this._awaitingContinue && this._mat) this._clockOn = true
  }

  // ---- input ---------------------------------------------------------------------------------

  /** Legacy pick(i, j): select / deselect / wrong -> reselect / match. */
  pick(i: number, j: number): PikachuEvent[] {
    const mat = this._mat
    if (this._busy || this._gameOver || this._awaitingContinue || !mat) return []
    if (!Number.isInteger(i) || !Number.isInteger(j)) return []
    if (i < 1 || i > this._cols || j < 1 || j > this._rows) return []
    if (mat[i][j] === 0) return []

    const first = this._firstSel
    if (!first) {
      this._firstSel = { i, j }
      return [sound('select'), { type: 'select', cell: { i, j } }]
    }
    if (first.i === i && first.j === j) {
      this._firstSel = null
      return [{ type: 'deselect' }]
    }

    const path = checkPath(mat, this._cols, this._rows, first.i, first.j, i, j)
    if (!path) {
      this._firstSel = { i, j }
      return [sound('wrong'), { type: 'select', cell: { i, j } }]
    }

    this._busy = true
    this._firstSel = null
    mat[first.i][first.j] = 0
    mat[i][j] = 0
    return [sound('match'), { type: 'match', a: { i: first.i, j: first.j }, b: { i, j }, path }]
  }

  /**
   * Legacy afterMatch(), called by the UI ~200 ms after a 'match' event: scoring, level gravity
   * (level > 1), level clear or deadlock handling. Like the original it does not look at
   * `gameOver`: a match animation that straddles the clock running out still completes.
   */
  resolveMatch(): PikachuEvent[] {
    const mat = this._mat
    if (!this._busy || !mat) return []

    // Proportional points minus what was already awarded: a full clear adds exactly pointsPerLevel.
    this._pairsDone++
    const target = Math.round((this.settings.pointsPerLevel * this._pairsDone) / this._levelPairs)
    this._score += target - this._levelAwarded
    this._levelAwarded = target

    this._remainPairs--
    if (this._score > this._best) this._best = this._score

    if (this._remainPairs === 0) {
      this._clockOn = false
      this._busy = false
      return this.nextLevel()
    }

    if (this._level > 1) {
      fixMatrix(mat, this._cols, this._rows, this._level)
      this._firstSel = null
    }
    this._busy = false

    if (isEnd(mat, this._cols, this._rows)) return this.deadlock()
    return []
  }

  /** Legacy doShuffle(). */
  shuffle(): PikachuEvent[] {
    const mat = this._mat
    if (this._busy || this._gameOver || this._awaitingContinue || !mat) return []
    if (this._blood <= 0) return [toast('Bạn đã hết lượt đổi vị trí')]
    this._blood--
    this._score -= this.settings.shufflePenalty
    repairMatrix(mat, this._cols, this._rows, this.rng)
    this._firstSel = null
    return [
      sound('start'),
      { type: 'shuffle', auto: false },
      toast(`Đã đổi vị trí (-${this.settings.shufflePenalty} điểm, còn ${this._blood} lượt)`),
    ]
  }

  /**
   * Legacy doHint(). The hint limit is per whole match. A hint that finds no pair is free; the
   * penalty is applied only when it is greater than zero.
   */
  hint(): PikachuEvent[] {
    const mat = this._mat
    if (this._busy || this._gameOver || this._awaitingContinue || !mat) return []
    if (this._hintsLeft <= 0) {
      return [toast(`Hết lượt gợi ý — mỗi ván chỉ có ${this.settings.hintLimit} lượt`)]
    }
    const rect = findCheat(mat, this._cols, this._rows, this.rng)
    if (!rect) return [toast('Không tìm được cặp nào')]

    this._hintsLeft--
    if (this.settings.hintPenalty > 0) this._score -= this.settings.hintPenalty
    const events: PikachuEvent[] = []
    if (this._hintsLeft === 0) events.push(toast('Đây là lượt gợi ý cuối cùng của ván'))
    events.push({ type: 'hint', a: { i: rect.x, j: rect.y }, b: { i: rect.width, j: rect.height } })
    return events
  }

  /**
   * Legacy clock tick: subtracts `dtSeconds` (clamped to 1 s so a returning tab does not lose a
   * whole chunk) from the level clock. Does nothing while paused or over. Level time up ends the
   * game with reason 'time_up'.
   */
  tick(dtSeconds: number): PikachuEvent[] {
    if (!this._clockOn || this._gameOver || !(dtSeconds > 0)) return []
    const dt = dtSeconds > 1 ? 1 : dtSeconds
    this._timeLeft -= dt
    if (this._timeLeft <= 0) {
      this._timeLeft = 0
      return this.timeUp()
    }
    return []
  }

  // ---- internals -----------------------------------------------------------------------------

  private levelBoard(level: number): number[][] {
    const boards = this.mode === 'room' ? this.boards : null
    if (boards) {
      const board = boards[level - 1]
      if (board && board.length === this._cols + 2 && board.every((c) => c.length === this._rows + 2)) {
        return board.map((col) => col.slice())
      }
    }
    return generateBoard(this._cols, this._rows, this.rng)
  }

  /** Legacy nextLevel(): time bonus, then end of the solo run or the level-cleared modal. */
  private nextLevel(): PikachuEvent[] {
    const bonus =
      this._timeLimit > 0 ? Math.round((this.settings.timeBonusMax * this._timeLeft) / this._timeLimit) : 0
    this._score += bonus
    if (this._score > this._best) this._best = this._score

    if (this.mode === 'solo' && this._level >= PIKACHU_LEVELS) {
      this._gameOver = true
      this._reason = 'cleared'
      return [{ type: 'game_over', reason: 'cleared', score: this._score, level: this._level }]
    }

    this._level++
    this._blood += this.settings.shuffleBonusPerLevel
    this._awaitingContinue = true
    return [{ type: 'level_cleared', level: this._level - 1, bonus, score: this._score }]
  }

  /** Legacy deadlock(): spends a shuffle life and repairs the board, or ends the run at 0 lives. */
  private deadlock(): PikachuEvent[] {
    const mat = this._mat as number[][]
    this._blood--
    if (this._blood <= 0) {
      this._clockOn = false
      this._gameOver = true
      this._reason = 'no_shuffles'
      return [
        sound('lose'),
        { type: 'game_over', reason: 'no_shuffles', score: this._score, level: this._level },
      ]
    }
    repairMatrix(mat, this._cols, this._rows, this.rng)
    this._firstSel = null
    return [
      sound('start'),
      { type: 'shuffle', auto: true },
      toast(`Không còn cặp nào — đã tự đổi vị trí (còn ${this._blood} lượt)`),
    ]
  }

  private timeUp(): PikachuEvent[] {
    this._clockOn = false
    this._gameOver = true
    this._reason = 'time_up'
    return [
      sound('lose'),
      { type: 'game_over', reason: 'time_up', score: this._score, level: this._level },
    ]
  }
}

export interface ProgressExtras {
  /** Path of the most recent match (as returned in the 'match' event) and when it was made (epoch ms). */
  lastPath?: Point[] | null
  pathTs?: number
  /** Current epoch ms: stamps updatedAt and expires lastPath after 1.5 s (legacy behaviour). */
  now: number
}

/** The progress payload the legacy client sent (score, level, board, selection, last path...). */
export function toProgress(snapshot: PikachuSnapshot, extras: ProgressExtras): PikachuProgress {
  const pathTs = extras.pathTs ?? 0
  const fresh = extras.lastPath && extras.now - pathTs < 1500 ? extras.lastPath : null
  const out: PikachuProgress = {
    score: snapshot.score,
    level: snapshot.level,
    blood: snapshot.blood,
    best: snapshot.best,
    timeLimit: snapshot.timeLimit,
    timeLeft: Math.round(snapshot.timeLeft * 10) / 10,
    totalPieces: snapshot.cols * snapshot.rows,
    remainPieces: snapshot.remainPairs * 2,
    cols: snapshot.cols,
    rows: snapshot.rows,
    firstSel: snapshot.firstSel,
    lastPath: fresh ? fresh.map((p) => ({ x: p.x, y: p.y })) : null,
    pathTs,
    updatedAt: extras.now,
  }
  if (snapshot.mat) out.mat = snapshot.mat
  return out
}
