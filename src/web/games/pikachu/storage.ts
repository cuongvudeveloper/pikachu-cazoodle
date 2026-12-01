// Persisted player preferences. localStorage keys are the ones the original client used.

const BEST_KEY = 'pikachu.best'
const SCORE_VER_KEY = 'pikachu.scoreVer'
const SIZE_KEY = 'pikachu.size'
const SOUND_KEY = 'pikachu.sound'

export type SizeMode = 'auto' | 'full'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode or quota: preferences simply do not persist.
  }
}

/**
 * The score scale was normalised per level once, which made older personal bests meaningless:
 * drop them exactly once when the new scale is first seen.
 */
export function migrateScoreVersion(): void {
  if (read(SCORE_VER_KEY) === '2') return
  try {
    localStorage.removeItem(BEST_KEY)
  } catch {
    // ignore
  }
  write(SCORE_VER_KEY, '2')
}

export function loadBest(): number {
  const n = parseInt(read(BEST_KEY) ?? '', 10)
  return Number.isFinite(n) ? n : 0
}

export function saveBest(best: number): void {
  write(BEST_KEY, String(best))
}

export function loadSizeMode(): SizeMode {
  return read(SIZE_KEY) === 'full' ? 'full' : 'auto'
}

export function saveSizeMode(mode: SizeMode): void {
  write(SIZE_KEY, mode)
}

export function loadSoundOn(): boolean {
  return read(SOUND_KEY) !== '0'
}

export function saveSoundOn(on: boolean): void {
  write(SOUND_KEY, on ? '1' : '0')
}
