// Types for the frozen oracle (pikachu-legacy.js). Test-only.
export interface LegacyOptions {
  random: () => number
  /** Room rules (window.PIKA_SETTINGS); missing keys fall back to the original defaults. */
  settings?: Record<string, number>
  /** Room mode (window.PIKA_ROOM_ID set): 16x9 boards, never ends after level 10. */
  roomMode?: boolean
  /** Room boards (window.PIKA_INITIAL_MATRIX). */
  boards?: number[][][]
  viewportW?: number
  viewportH?: number
  coarse?: boolean
}

export interface LegacyState {
  level: number
  blood: number
  score: number
  best: number
  hintsLeft: number
  remainPairs: number
  levelPairs: number
  pairsDone: number
  levelAwarded: number
  timeLimit: number
  timeLeft: number
  mat: number[][] | null
  firstSel: { i: number; j: number } | null
  busy: boolean
  gameOver: boolean
  cols: number
  rows: number
  clockOn: boolean
}

export interface LegacyPoint {
  x: number
  y: number
}

export interface LegacyModal {
  title: string
  html: string
  actions: Array<{ label: string; fn: (() => void) | null; ghost?: boolean }>
  wasRunning: boolean
}

export interface Legacy {
  log: { sounds: string[]; toasts: string[]; modals: LegacyModal[]; paths: LegacyPoint[][]; reports: number }
  state(): LegacyState
  setViewport(w: number, h: number, coarse: boolean): void
  setDims(cols: number, rows: number): void
  setMat(mat: number[][]): void
  setBest(best: number): void
  chooseSize(): [number, number]
  newGame(): void
  startLevel(): void
  pick(i: number, j: number): void
  afterMatch(): void
  doHint(): void
  doShuffle(): void
  setSizeMode(mode: 'auto' | 'full'): void
  tickMs(ms: number): void
  clickModal(index: number): void
  visibility(hidden: boolean, modalOpen: boolean): void
  algo: {
    newMatrix(): number[][]
    getNewMatrix(): number[][]
    getSeededMatrix(seed: number): number[][]
    checkPath(a: number[][], i1: number, j1: number, i2: number, j2: number): LegacyPoint[] | null
    findTwin(a: number[][], i1: number, j1: number): LegacyPoint | null
    isEnd(a: number[][]): boolean
    findCheat(a: number[][]): { x: number; y: number; width: number; height: number } | null
    permutation(n: number): number[]
    mixArray(a: number[], n: number): void
    mixPair(a: number[], aa: number[], n: number): void
    repairMatrix(a: number[][]): void
    fixZone(a: number[][], i1: number, j1: number, i2: number, j2: number, vec: number): void
    fixMatrix(a: number[][], type: number): void
    createSeededRandom(seed: number): () => number
    PRESETS: Array<[number, number]>
  }
}

export function createLegacy(options: LegacyOptions): Legacy
