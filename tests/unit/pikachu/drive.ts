// Scripted differential driver: runs the frozen original (tests/legacy) and the new PikachuGame
// side by side under identical action scripts and the same rng sequence, comparing the full
// observable state after EVERY step.
import { expect } from 'vitest'
import { createLegacy } from '../../legacy/pikachu-legacy'
import type { Legacy } from '../../legacy/pikachu-legacy'
import { generateMatchBoards } from '../../../src/shared/games/pikachu/board'
import { checkPath } from '../../../src/shared/games/pikachu/engine'
import { PikachuGame } from '../../../src/shared/games/pikachu/game'
import type { PikachuEvent } from '../../../src/shared/games/pikachu/game'
import { parsePikachuSettings } from '../../../src/shared/games/pikachu/settings'
import type { PikachuSettings } from '../../../src/shared/games/pikachu/settings'
import { intBelow, rngOf } from './helpers'

export interface Scenario {
  name: string
  seed: number
  mode: 'solo' | 'room'
  settings?: Partial<PikachuSettings>
  /** Room only: play the seeded match boards (levels 1..10) or random boards from level 1. */
  boards?: boolean
  viewport?: { w: number; h: number; coarse: boolean }
  steps: number
  /** Probability that a pick is a real, connectable pair. */
  smart: number
  /** Tick sizes in ms the script chooses from. */
  ticks: number[]
  /** Relative weights of non-pick actions. */
  weights?: { tick?: number; hint?: number; shuffle?: number; pause?: number; resize?: number }
  maxGames?: number
}

export interface Counters {
  levelCleared: number
  gameOverCleared: number
  gameOverTimeUp: number
  gameOverNoShuffles: number
  autoShuffle: number
  manualShuffle: number
  hint: number
  hintNoPair: number
  hintLimitToast: number
  shuffleNoLives: number
  resize: number
  maxLevelRoom: number
  matches: number
  games: number
}

export function newCounters(): Counters {
  return {
    levelCleared: 0, gameOverCleared: 0, gameOverTimeUp: 0, gameOverNoShuffles: 0, autoShuffle: 0,
    manualShuffle: 0, hint: 0, hintNoPair: 0, hintLimitToast: 0, shuffleNoLives: 0, resize: 0,
    maxLevelRoom: 0, matches: 0, games: 0,
  }
}

function compareState(label: string, legacy: Legacy, game: PikachuGame): void {
  const o = legacy.state()
  const n = game.snapshot()
  expect(n.level, `${label}: level`).toBe(o.level)
  expect(n.blood, `${label}: blood`).toBe(o.blood)
  expect(n.score, `${label}: score`).toBe(o.score)
  expect(n.best, `${label}: best`).toBe(o.best)
  expect(n.hintsLeft, `${label}: hintsLeft`).toBe(o.hintsLeft)
  expect(n.remainPairs, `${label}: remainPairs`).toBe(o.remainPairs)
  expect(n.levelPairs, `${label}: levelPairs`).toBe(o.levelPairs)
  expect(n.pairsDone, `${label}: pairsDone`).toBe(o.pairsDone)
  expect(n.levelAwarded, `${label}: levelAwarded`).toBe(o.levelAwarded)
  expect(n.timeLimit, `${label}: timeLimit`).toBe(o.timeLimit)
  expect(n.timeLeft, `${label}: timeLeft`).toBe(o.timeLeft)
  expect(n.firstSel, `${label}: firstSel`).toEqual(o.firstSel)
  expect(n.busy, `${label}: busy`).toBe(o.busy)
  expect(n.gameOver, `${label}: gameOver`).toBe(o.gameOver)
  expect(n.cols, `${label}: cols`).toBe(o.cols)
  expect(n.rows, `${label}: rows`).toBe(o.rows)
  expect(n.clockRunning, `${label}: clock`).toBe(o.clockOn)
  expect(n.mat, `${label}: mat`).toEqual(o.mat)
}

function randomLiveCell(mat: number[][], cols: number, rows: number, rng: () => number): { i: number; j: number } | null {
  const live: Array<{ i: number; j: number }> = []
  for (let i = 1; i <= cols; i++) for (let j = 1; j <= rows; j++) if (mat[i][j] > 0) live.push({ i, j })
  return live.length ? live[intBelow(rng, live.length)] : null
}

/** A tile that has a connectable twin (the twin of `from` when a tile is already selected). */
function smartCell(
  mat: number[][], cols: number, rows: number, from: { i: number; j: number } | null, rng: () => number
): { i: number; j: number } | null {
  if (from) {
    const twins: Array<{ i: number; j: number }> = []
    for (let i = 1; i <= cols; i++) {
      for (let j = 1; j <= rows; j++) {
        if ((i !== from.i || j !== from.j) && mat[i][j] === mat[from.i][from.j]) twins.push({ i, j })
      }
    }
    const start = twins.length ? intBelow(rng, twins.length) : 0
    for (let n = 0; n < twins.length; n++) {
      const t = twins[(start + n) % twins.length]
      if (checkPath(mat, cols, rows, from.i, from.j, t.i, t.j)) return t
    }
    return randomLiveCell(mat, cols, rows, rng)
  }
  for (let attempt = 0; attempt < 40; attempt++) {
    const a = randomLiveCell(mat, cols, rows, rng)
    if (!a) return null
    for (let i = 1; i <= cols; i++) {
      for (let j = 1; j <= rows; j++) {
        if ((i !== a.i || j !== a.j) && mat[i][j] === mat[a.i][a.j] && checkPath(mat, cols, rows, a.i, a.j, i, j)) return a
      }
    }
  }
  return randomLiveCell(mat, cols, rows, rng)
}

export function runScenario(sc: Scenario, counters: Counters): { legacy: Legacy; game: PikachuGame } {
  const settings = parsePikachuSettings(sc.settings ?? {})
  const rngLegacy = rngOf(sc.seed)
  const rngGame = rngOf(sc.seed)
  const meta = rngOf(sc.seed ^ 0x5bd1e995)
  const boards = sc.mode === 'room' && sc.boards ? generateMatchBoards(sc.seed + 17) : undefined
  const vp = sc.viewport ?? { w: 1300, h: 800, coarse: false }

  const legacy = createLegacy({
    random: rngLegacy, settings: { ...settings }, roomMode: sc.mode === 'room', boards,
    viewportW: vp.w, viewportH: vp.h, coarse: vp.coarse,
  })
  const [cols, rows] = legacy.chooseSize()
  const game = new PikachuGame({
    mode: sc.mode, settings, rng: rngGame, boardSize: { cols, rows },
    boards: boards ? boards.map((b) => b.map((c) => c.slice())) : undefined,
  })

  let sounds = 0
  let toasts = 0
  let modals = 0
  let pendingModal = false
  let games = 0

  /** Compares sounds, toasts and modals produced since the last call with the game's events. */
  function compareEvents(label: string, events: PikachuEvent[]): void {
    const cues = events.flatMap((e) => (e.type === 'sound' ? [e.cue] : []))
    const messages = events.flatMap((e) => (e.type === 'toast' ? [e.message] : []))
    expect(cues, `${label}: sounds`).toEqual(legacy.log.sounds.slice(sounds))
    expect(messages, `${label}: toasts`).toEqual(legacy.log.toasts.slice(toasts))
    sounds = legacy.log.sounds.length
    toasts = legacy.log.toasts.length

    const newModals = legacy.log.modals.slice(modals)
    modals = legacy.log.modals.length
    const expectedTitles: string[] = []
    for (const e of events) {
      if (e.type === 'level_cleared') {
        expectedTitles.push(`Qua bàn ${e.level}`)
        counters.levelCleared++
        pendingModal = true
        expect(newModals[expectedTitles.length - 1]?.html, `${label}: level modal`).toContain(`<b>+${e.bonus}</b>`)
        expect(newModals[expectedTitles.length - 1]?.html).toContain(`Tổng điểm: <b>${e.score}</b>`)
      } else if (e.type === 'game_over') {
        if (e.reason === 'cleared') { expectedTitles.push('🏆 Hoàn thành!'); counters.gameOverCleared++ }
        else if (e.reason === 'no_shuffles') { expectedTitles.push('Hết lượt đổi'); counters.gameOverNoShuffles++ }
        else { if (sc.mode === 'solo') expectedTitles.push('Hết giờ'); counters.gameOverTimeUp++ }
      } else if (e.type === 'shuffle') {
        if (e.auto) counters.autoShuffle++
        else counters.manualShuffle++
      } else if (e.type === 'hint') {
        counters.hint++
      } else if (e.type === 'toast') {
        if (e.message === 'Không tìm được cặp nào') counters.hintNoPair++
        if (e.message.startsWith('Hết lượt gợi ý')) counters.hintLimitToast++
        if (e.message === 'Bạn đã hết lượt đổi vị trí') counters.shuffleNoLives++
      }
    }
    expect(newModals.map((m) => m.title), `${label}: modals`).toEqual(expectedTitles)
  }

  function startNewGame(label: string): void {
    legacy.newGame()
    const events = game.newGame()
    pendingModal = false
    games++
    counters.games++
    compareEvents(label, events)
    compareState(label, legacy, game)
  }

  const label = (step: number, what: string) => `${sc.name}#${step} ${what}`
  startNewGame(label(0, 'newGame'))

  const w = { tick: 20, hint: 5, shuffle: 3, pause: 2, resize: sc.mode === 'solo' ? 2 : 0, ...sc.weights }
  const total = w.tick + w.hint + w.shuffle + w.pause + w.resize + 70

  for (let step = 1; step <= sc.steps; step++) {
    const state = legacy.state()

    if (pendingModal) {
      // Level-cleared modal is open: only "next level" (or inert clock calls) are possible.
      if (meta() < 0.9) {
        legacy.clickModal(0)
        const events = game.continueToNextLevel()
        pendingModal = false
        compareEvents(label(step, 'continue'), events)
      } else {
        legacy.tickMs(500)
        compareEvents(label(step, 'tick in modal'), game.tick(0.5))
      }
      compareState(label(step, 'modal'), legacy, game)
      continue
    }

    if (state.gameOver) {
      if (games < (sc.maxGames ?? 3) && meta() < 0.6) {
        startNewGame(label(step, 'replay'))
      } else if (meta() < 0.5) {
        // Everything is inert after game over.
        legacy.pick(1, 1); legacy.doHint(); legacy.doShuffle(); legacy.tickMs(1000)
        const events = [...game.pick(1, 1), ...game.hint(), ...game.shuffle(), ...game.tick(1)]
        compareEvents(label(step, 'inert'), events)
        compareState(label(step, 'inert'), legacy, game)
      } else {
        break
      }
      continue
    }

    if (state.busy) {
      if (meta() < 0.8) {
        legacy.afterMatch()
        counters.matches++
        const events = game.resolveMatch()
        compareEvents(label(step, 'resolve'), events)
      } else {
        // Busy: input is ignored, the clock keeps running.
        legacy.pick(1, 1); legacy.doHint(); legacy.doShuffle()
        const ms = sc.ticks[intBelow(meta, sc.ticks.length)]
        legacy.tickMs(ms)
        const events = [...game.pick(1, 1), ...game.hint(), ...game.shuffle(), ...game.tick(ms / 1000)]
        compareEvents(label(step, 'busy'), events)
      }
      compareState(label(step, 'busy'), legacy, game)
      continue
    }

    const roll = meta() * total
    let events: PikachuEvent[] = []
    let what: string
    if (roll < w.tick) {
      const ms = sc.ticks[intBelow(meta, sc.ticks.length)]
      legacy.tickMs(ms)
      events = game.tick(ms / 1000)
      what = `tick ${ms}`
    } else if (roll < w.tick + w.hint) {
      legacy.doHint()
      events = game.hint()
      what = 'hint'
    } else if (roll < w.tick + w.hint + w.shuffle) {
      legacy.doShuffle()
      events = game.shuffle()
      what = 'shuffle'
    } else if (roll < w.tick + w.hint + w.shuffle + w.pause) {
      const hidden = meta() < 0.5
      legacy.visibility(hidden, false)
      if (hidden) game.pause()
      else game.resume()
      what = hidden ? 'pause' : 'resume'
    } else if (roll < w.tick + w.hint + w.shuffle + w.pause + w.resize) {
      legacy.setSizeMode(meta() < 0.5 ? 'full' : 'auto')
      const o = legacy.state()
      events = game.resize(o.cols, o.rows)
      counters.resize++
      what = `resize ${o.cols}x${o.rows}`
    } else {
      const snap = game.snapshot()
      let cell: { i: number; j: number } | null = null
      if (meta() < sc.smart && snap.mat) cell = smartCell(snap.mat, snap.cols, snap.rows, snap.firstSel, meta)
      if (!cell) {
        cell = { i: intBelow(meta, snap.cols + 4) - 1, j: intBelow(meta, snap.rows + 4) - 1 }
      }
      legacy.pick(cell.i, cell.j)
      events = game.pick(cell.i, cell.j)
      what = `pick ${cell.i},${cell.j}`
    }
    compareEvents(label(step, what), events)
    compareState(label(step, what), legacy, game)
    if (sc.mode === 'room') counters.maxLevelRoom = Math.max(counters.maxLevelRoom, game.level)
  }

  // Both implementations must have consumed exactly the same amount of randomness.
  expect(rngGame(), `${sc.name}: rng position`).toBe(rngLegacy())
  return { legacy, game }
}
