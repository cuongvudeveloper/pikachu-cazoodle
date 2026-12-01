// Full game-flow differential tests: the original client flow (frozen oracle) and PikachuGame
// are driven with identical action scripts and compared after every single step.
import { afterAll, describe, expect, it } from 'vitest'
import { newCounters, runScenario } from './drive'
import type { Scenario } from './drive'

const counters = newCounters()

const FINISHER = {
  shuffleLimit: 30, shuffleBonusPerLevel: 5, hintLimit: 20, secPerPiece: 10,
}

const scenarios: Scenario[] = [
  // Solo, default rules, 16x9 desktop board.
  { name: 'solo-default-a', seed: 1, mode: 'solo', steps: 2500, smart: 0.8, ticks: [0, 16, 250, 250, 1000, 1500, 5000] },
  { name: 'solo-default-b', seed: 2, mode: 'solo', steps: 2500, smart: 0.9, ticks: [250, 1000, 20000] },
  // Solo, plays every level to the end (level 10 cleared -> game over 'cleared').
  {
    name: 'solo-finisher', seed: 3, mode: 'solo', settings: FINISHER, steps: 9000, smart: 0.97, maxGames: 1,
    ticks: [250], weights: { tick: 5, hint: 1, shuffle: 1, pause: 1, resize: 0 },
  },
  {
    name: 'solo-finisher-2', seed: 33, mode: 'solo', settings: FINISHER, steps: 9000, smart: 0.99, maxGames: 1,
    ticks: [0, 250, 500], weights: { tick: 4, hint: 1, shuffle: 0, pause: 1, resize: 0 },
  },
  // Solo on phones: portrait presets, touch sizing, size switching.
  {
    name: 'solo-phone', seed: 4, mode: 'solo', viewport: { w: 390, h: 640, coarse: true },
    steps: 3000, smart: 0.85, ticks: [250, 1000], weights: { resize: 4 },
  },
  {
    name: 'solo-small', seed: 5, mode: 'solo', viewport: { w: 700, h: 340, coarse: true },
    steps: 3000, smart: 0.85, ticks: [250, 1000], weights: { resize: 4 },
  },
  // Non-default rules.
  {
    name: 'solo-custom-rules', seed: 6, mode: 'solo',
    settings: { secPerPiece: 2, pointsPerLevel: 1000, timeBonusMax: 1000, shufflePenalty: 130, hintLimit: 8, hintPenalty: 30, shuffleLimit: 4, shuffleBonusPerLevel: 3 },
    steps: 3500, smart: 0.9, ticks: [250, 1000, 3000], weights: { hint: 10, shuffle: 6 },
  },
  {
    name: 'solo-odd-rules', seed: 7, mode: 'solo',
    settings: { pointsPerLevel: 770, timeBonusMax: 38, shufflePenalty: 0, hintLimit: 0, shuffleLimit: 0, shuffleBonusPerLevel: 0 },
    steps: 3000, smart: 0.9, ticks: [250, 1000], maxGames: 8, weights: { hint: 8, shuffle: 8 },
  },
  // Time-up: a 6x6 phone-ish board with 1 s per piece and large ticks.
  {
    name: 'solo-time-up', seed: 8, mode: 'solo', settings: { secPerPiece: 1 }, steps: 3000, smart: 0.9,
    ticks: [1000, 1000, 5000], maxGames: 6, weights: { tick: 400 },
  },
  {
    name: 'room-time-up', seed: 14, mode: 'room', boards: true, settings: { secPerPiece: 1 }, steps: 2000, smart: 0.9,
    ticks: [1000, 1000, 5000], maxGames: 4, weights: { tick: 400 },
  },
  // Deadlocks with no shuffles left.
  {
    name: 'solo-no-lives', seed: 9, mode: 'solo', settings: { shuffleLimit: 1, shuffleBonusPerLevel: 0 }, steps: 4000,
    smart: 0.97, ticks: [250], maxGames: 12, weights: { tick: 2, hint: 0, shuffle: 0, pause: 0, resize: 0 },
  },
  // Room mode: 16x9 only, seeded boards for levels 1..10 then random boards, never ends after 10.
  {
    name: 'room-boards', seed: 10, mode: 'room', boards: true, steps: 3000, smart: 0.9, ticks: [250, 1000, 20000],
  },
  {
    name: 'room-finisher', seed: 11, mode: 'room', boards: true, settings: FINISHER, steps: 12000, smart: 0.98, maxGames: 1,
    ticks: [250], weights: { tick: 5, hint: 1, shuffle: 1, pause: 1, resize: 0 },
  },
  {
    name: 'room-no-boards', seed: 12, mode: 'room', boards: false, settings: { shuffleLimit: 12 }, steps: 3000, smart: 0.95, ticks: [250],
    weights: { tick: 5, hint: 3, shuffle: 2, pause: 1, resize: 0 },
  },
  {
    name: 'room-custom', seed: 13, mode: 'room', boards: true,
    settings: { secPerPiece: 3, pointsPerLevel: 450, timeBonusMax: 300, shufflePenalty: 90, hintLimit: 5, hintPenalty: 20, shuffleLimit: 6, shuffleBonusPerLevel: 2 },
    steps: 4000, smart: 0.93, ticks: [250, 1000, 4000], maxGames: 5,
  },
]

describe('PikachuGame vs the original game flow (differential)', () => {
  for (const sc of scenarios) {
    it(`stays identical to the original in scenario ${sc.name}`, () => {
      runScenario(sc, counters)
    }, 120_000)
  }

  // A few extra seeds of the generic scenarios widen the random coverage.
  for (let seed = 100; seed < 112; seed++) {
    it(`stays identical to the original for random solo script seed ${seed}`, () => {
      runScenario(
        { name: `solo-rand-${seed}`, seed, mode: 'solo', steps: 1500, smart: 0.5 + (seed % 5) / 10, ticks: [0, 100, 250, 1000, 7000], maxGames: 6 },
        counters
      )
    }, 120_000)
    it(`stays identical to the original for random room script seed ${seed}`, () => {
      runScenario(
        { name: `room-rand-${seed}`, seed, mode: 'room', boards: seed % 2 === 0, steps: 1500, smart: 0.5 + (seed % 5) / 10, ticks: [0, 100, 250, 1000, 7000], maxGames: 6 },
        counters
      )
    }, 120_000)
  }

  afterAll(() => {
    // The scripts must actually have exercised the interesting branches.
    console.log('differential coverage', JSON.stringify(counters))
  })

  it('exercised every interesting branch across the scenarios', () => {
    expect(counters.matches).toBeGreaterThan(2000)
    expect(counters.levelCleared).toBeGreaterThan(20)
    expect(counters.gameOverCleared).toBeGreaterThan(0)
    expect(counters.gameOverTimeUp).toBeGreaterThan(0)
    expect(counters.gameOverNoShuffles).toBeGreaterThan(0)
    expect(counters.autoShuffle).toBeGreaterThan(0)
    expect(counters.manualShuffle).toBeGreaterThan(0)
    expect(counters.hint).toBeGreaterThan(0)
    expect(counters.hintLimitToast).toBeGreaterThan(0)
    expect(counters.shuffleNoLives).toBeGreaterThan(0)
    expect(counters.resize).toBeGreaterThan(0)
    expect(counters.maxLevelRoom).toBeGreaterThanOrEqual(11)
  })
})
