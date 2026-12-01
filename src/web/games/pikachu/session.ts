// Drives one Pikachu run: owns the headless PikachuGame, feeds it input and wall-clock time, and
// turns its events into board updates, sounds, toasts and callbacks. No React in here, so it is
// easy to reason about and to unit test; React only subscribes through `hooks`.
import { PikachuGame, toProgress } from '../../../shared/games/pikachu/game'
import type { GameOverReason, PikachuEvent } from '../../../shared/games/pikachu/game'
import { ROOM_COLS, ROOM_ROWS } from '../../../shared/games/pikachu/board'
import { chooseBoardSize } from '../../../shared/games/pikachu/engine'
import type { BoardSize, Rng } from '../../../shared/games/pikachu/engine'
import type { PikachuProgress } from '../../../shared/games/pikachu/progress'
import type { PikachuSettings } from '../../../shared/games/pikachu/settings'
import type { BoardView, Cell } from './boardView'
import type { SoundPlayer } from './sound'
import { loadBest, migrateScoreVersion, saveBest } from './storage'
import type { SizeMode } from './storage'
import { minSec } from './timeBar'

/** Length of the connecting-line animation before the pair is resolved (original value). */
export const MATCH_MS = 200
/** How long a hint stays highlighted. */
export const HINT_MS = 1200
/** Level clock cadence; elapsed time is measured with performance.now(), not by counting ticks. */
export const CLOCK_MS = 250
/** Ignore window events until the viewport really changed by this much (avoids size flip-flop). */
const RELAYOUT_HYSTERESIS = 24

export type PauseReason = 'modal' | 'hidden' | 'stopped'

export interface HudState {
  level: number
  blood: number
  score: number
  best: number
  hintsLeft: number
  hintLimit: number
  shufflePenalty: number
  cols: number
  rows: number
  gameOver: GameOverReason | null
  awaitingContinue: boolean
}

export interface GameOverInfo {
  reason: GameOverReason
  score: number
  level: number
  durationSeconds: number
}

export interface SessionHooks {
  onHud: (hud: HudState) => void
  onToast: (message: string) => void
  /** A fresh run started (also called for the very first one). */
  onNewGame?: () => void
  onLevelCleared?: (info: { level: number; bonus: number; score: number }) => void
  onGameOver?: (info: GameOverInfo) => void
  /** The legacy sync points: select, match, level start, shuffle, after match. */
  onSync?: () => void
}

export interface SessionConfig {
  mode: 'solo' | 'room'
  settings: PikachuSettings
  rng: Rng
  /** Room boards from `enter`; level n uses boards[n - 1]. */
  boards?: number[][][]
  sizeMode?: SizeMode
  /** Wait for the stage to have a real size before choosing the board size. */
  waitForSize?: boolean
}

export interface SessionOptions extends SessionConfig {
  view: BoardView
  sound: SoundPlayer
  hooks: SessionHooks
}

function isEditable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
}

export class PikachuSession {
  private game: PikachuGame | null = null
  private sizeMode: SizeMode
  private readonly paused = new Set<PauseReason>()
  private clockTimer: ReturnType<typeof setInterval> | undefined
  private matchTimer: ReturnType<typeof setTimeout> | undefined
  private hintTimer: ReturnType<typeof setTimeout> | undefined
  private resizeTimer: ReturnType<typeof setTimeout> | undefined
  private lastTs = 0
  private lastPath: Array<{ x: number; y: number }> | null = null
  private pathTs = 0
  private startedAt = 0
  private savedBest = 0
  private builtW = 0
  private builtH = 0
  private destroyed = false
  private started = false

  constructor(private readonly opts: SessionOptions) {
    this.sizeMode = opts.sizeMode ?? 'auto'
    opts.view.onResize = () => this.scheduleRelayout(0)
  }

  // ---- lifecycle -----------------------------------------------------------------------------

  start(): void {
    if (this.started || this.destroyed) return
    this.started = true
    migrateScoreVersion()
    this.savedBest = loadBest()
    this.opts.sound.prepare()
    if (typeof document !== 'undefined' && document.hidden) this.paused.add('hidden')
    document.addEventListener('visibilitychange', this.onVisibility)
    document.addEventListener('keydown', this.onKey)
    window.addEventListener('resize', this.onWindowResize)
    window.addEventListener('orientationchange', this.onOrientation)
    this.lastTs = performance.now()
    this.clockTimer = setInterval(this.tick, CLOCK_MS)
    this.newGame()
  }

  destroy(): void {
    this.destroyed = true
    clearInterval(this.clockTimer)
    clearTimeout(this.matchTimer)
    clearTimeout(this.hintTimer)
    clearTimeout(this.resizeTimer)
    document.removeEventListener('visibilitychange', this.onVisibility)
    document.removeEventListener('keydown', this.onKey)
    window.removeEventListener('resize', this.onWindowResize)
    window.removeEventListener('orientationchange', this.onOrientation)
    this.opts.view.onResize = null
  }

  /** Starts a fresh run (level 1). In solo the board size is chosen again. */
  newGame(): void {
    if (this.destroyed) return
    clearTimeout(this.matchTimer)
    clearTimeout(this.hintTimer)
    this.matchTimer = undefined
    const { mode, settings, rng, boards } = this.opts
    const best = Math.max(this.savedBest, this.game?.best ?? 0)
    this.game = new PikachuGame({ mode, settings, rng, boardSize: this.chooseSize(), boards, best })
    this.lastPath = null
    this.pathTs = 0
    this.startedAt = Date.now()
    this.lastTs = performance.now()
    this.opts.hooks.onNewGame?.()
    this.handle(this.game.newGame())
    this.emitHud()
  }

  /** Permanently freezes input and the clock (room over, forfeited...). */
  stop(): void {
    this.paused.add('stopped')
    this.game?.pause()
    this.emitHud()
  }

  get stopped(): boolean {
    return this.paused.has('stopped')
  }

  get hud(): HudState | null {
    return this.buildHud()
  }

  /** Progress payload for the room API, built from the live state. */
  progress(): PikachuProgress | null {
    if (!this.game || !this.game.mat) return null
    return toProgress(this.game.snapshot(), { lastPath: this.lastPath, pathTs: this.pathTs, now: Date.now() })
  }

  // ---- pause ---------------------------------------------------------------------------------

  setPaused(reason: PauseReason, on: boolean): void {
    const before = this.paused.size
    if (on) this.paused.add(reason)
    else this.paused.delete(reason)
    if (this.paused.size === 0) {
      this.lastTs = performance.now()
      this.game?.resume()
    } else if (before === 0) {
      this.game?.pause()
    }
  }

  private onVisibility = (): void => {
    this.setPaused('hidden', document.hidden)
  }

  // ---- input ---------------------------------------------------------------------------------

  private get canAct(): boolean {
    return !this.destroyed && !this.stopped && this.game !== null
  }

  pick(i: number, j: number): void {
    if (!this.canAct) return
    this.handle(this.game!.pick(i, j))
  }

  hint(): void {
    if (!this.canAct) return
    this.handle(this.game!.hint())
    this.emitHud()
  }

  shuffle(): void {
    if (!this.canAct) return
    this.handle(this.game!.shuffle())
    this.emitHud()
  }

  /** Esc: drop the current selection (selecting the same tile again toggles it off). */
  clearSelection(): void {
    const sel = this.game?.firstSel
    if (sel) this.pick(sel.i, sel.j)
  }

  continueToNextLevel(): void {
    if (!this.canAct) return
    this.handle(this.game!.continueToNextLevel())
    this.emitHud()
  }

  /** Solo only: switch between auto and full 16x9, restarting the current level. */
  setSizeMode(mode: SizeMode): void {
    this.sizeMode = mode
    if (this.opts.mode === 'room' || !this.game || this.destroyed) return
    const size = this.chooseSize()
    this.handle(this.game.resize(size.cols, size.rows))
    this.emitHud()
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || this.paused.has('modal') || Number(document.body.dataset.modalCount ?? '0') > 0 || isEditable(e.target)) return
    if (e.key === 'Escape') this.clearSelection()
    else if (e.key === 'h' || e.key === 'H') this.hint()
  }

  // ---- layout --------------------------------------------------------------------------------

  private coarsePointer(): boolean {
    return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  }

  private chooseSize(): BoardSize {
    if (this.opts.mode === 'room' || this.sizeMode === 'full') return { cols: ROOM_COLS, rows: ROOM_ROWS }
    const { w, h } = this.opts.view.stageSize()
    return chooseBoardSize(w, h, this.coarsePointer())
  }

  private onWindowResize = (): void => this.scheduleRelayout(120)
  private onOrientation = (): void => this.scheduleRelayout(250)

  private scheduleRelayout(delay: number): void {
    clearTimeout(this.resizeTimer)
    this.resizeTimer = setTimeout(() => this.relayout(), delay)
  }

  /**
   * Re-scales, and re-picks the board size when the viewport changed a lot. The board is only
   * rebuilt while the level is untouched so nobody loses progress to a rotation.
   */
  relayout(): void {
    this.opts.view.layout()
    const g = this.game
    if (!g || g.gameOver || g.busy || this.sizeMode === 'full' || this.opts.mode === 'room') return
    if (
      Math.abs(window.innerWidth - this.builtW) < RELAYOUT_HYSTERESIS &&
      Math.abs(window.innerHeight - this.builtH) < RELAYOUT_HYSTERESIS
    ) {
      return
    }
    const size = this.chooseSize()
    if (size.cols === g.cols && size.rows === g.rows) {
      this.builtW = window.innerWidth
      this.builtH = window.innerHeight
      return
    }
    if (g.remainPairs === (g.cols * g.rows) / 2) {
      this.handle(g.resize(size.cols, size.rows))
      this.emitHud()
    }
  }

  // ---- clock ---------------------------------------------------------------------------------

  private tick = (): void => {
    const ts = performance.now()
    const dt = (ts - this.lastTs) / 1000
    this.lastTs = ts
    const g = this.game
    if (!g || this.paused.size > 0) return
    const events = g.tick(dt)
    this.renderTime()
    if (events.length > 0) {
      this.handle(events)
      this.emitHud()
    }
  }

  private renderTime(): void {
    const g = this.game
    if (!g) return
    const fraction = g.timeLimit > 0 ? Math.max(0, g.timeLeft / g.timeLimit) : 0
    this.opts.view.setTime(fraction, minSec(g.timeLeft))
  }

  // ---- event handling ------------------------------------------------------------------------

  private sync(): void {
    this.opts.hooks.onSync?.()
  }

  private handle(events: PikachuEvent[]): void {
    const { view, sound, hooks } = this.opts
    const g = this.game
    if (!g) return
    for (const e of events) {
      switch (e.type) {
        case 'sound':
          sound.play(e.cue)
          break
        case 'toast':
          hooks.onToast(e.message)
          break
        case 'select':
          view.select(e.cell)
          this.sync()
          break
        case 'deselect':
          view.select(null)
          this.sync()
          break
        case 'match':
          view.select(null)
          view.hide(e.a)
          view.hide(e.b)
          view.drawPath(e.path)
          this.lastPath = e.path
          this.pathTs = Date.now()
          this.sync()
          this.matchTimer = setTimeout(this.afterMatch, MATCH_MS)
          break
        case 'hint':
          this.showHint(e.a, e.b)
          break
        case 'shuffle':
          view.setMatrix(g.mat ?? [])
          this.sync()
          break
        case 'level_start':
          this.onLevelStart(g)
          break
        case 'level_cleared':
          hooks.onLevelCleared?.({ level: e.level, bonus: e.bonus, score: e.score })
          break
        case 'game_over':
          this.renderTime()
          hooks.onGameOver?.({
            reason: e.reason,
            score: e.score,
            level: e.level,
            durationSeconds: Math.max(0, Math.round((Date.now() - this.startedAt) / 1000)),
          })
          break
      }
    }
  }

  private onLevelStart(g: PikachuGame): void {
    const { view } = this.opts
    if (view.cols !== g.cols || view.rows !== g.rows) view.build(g.cols, g.rows)
    clearTimeout(this.hintTimer)
    view.hideLines()
    view.setMatrix(g.mat ?? [])
    this.builtW = window.innerWidth
    this.builtH = window.innerHeight
    this.renderTime()
    this.sync()
  }

  private showHint(a: Cell, b: Cell): void {
    const { view } = this.opts
    clearTimeout(this.hintTimer)
    view.setHint([a, b])
    this.hintTimer = setTimeout(() => view.clearHints(), HINT_MS)
  }

  /** Legacy afterMatch(), fired 200 ms after a pair was joined. */
  private afterMatch = (): void => {
    this.matchTimer = undefined
    const g = this.game
    if (this.destroyed || !g) return
    const { view } = this.opts
    view.hideLines()
    const levelBefore = g.level
    const events = g.resolveMatch()
    // From level 2 the remaining tiles slide towards one side after each pair.
    if (g.remainPairs > 0 && levelBefore > 1) view.setMatrix(g.mat ?? [])
    if (g.best > this.savedBest) {
      this.savedBest = g.best
      saveBest(g.best)
    }
    this.handle(events)
    this.emitHud()
    this.sync()
  }

  // ---- HUD -----------------------------------------------------------------------------------

  private buildHud(): HudState | null {
    const g = this.game
    if (!g) return null
    return {
      level: g.level,
      blood: g.blood,
      score: g.score,
      best: g.best,
      hintsLeft: g.hintsLeft,
      hintLimit: this.opts.settings.hintLimit,
      shufflePenalty: this.opts.settings.shufflePenalty,
      cols: g.cols,
      rows: g.rows,
      gameOver: g.gameOverReason,
      awaitingContinue: g.awaitingContinue,
    }
  }

  private emitHud(): void {
    const hud = this.buildHud()
    if (hud) this.opts.hooks.onHud(hud)
  }
}
