import { act, fireEvent } from '@testing-library/react'
import { vi } from 'vitest'
import { checkPath } from '../../src/shared/games/pikachu/engine'

/** jsdom has no layout: give every element a 1000 x 700 box so the board picks 16 x 9. */
export function stubLayout(): void {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1000 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 700 })
  Element.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
}

/** Sprite preloading and audio never resolve in jsdom; replace them with instant fakes. */
export function stubMedia(): void {
  class FakeImage {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    set src(_v: string) {
      void Promise.resolve().then(() => this.onload?.())
    }
  }
  class FakeAudio {
    preload = ''
    currentTime = 0
    addEventListener(): void {}
    play(): Promise<void> {
      return Promise.resolve()
    }
    pause(): void {}
  }
  vi.stubGlobal('Image', FakeImage)
  vi.stubGlobal('Audio', FakeAudio)
}

export function boardEl(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('.pk-board')
  if (!el) throw new Error('board not rendered')
  return el
}

export function tileEl(container: HTMLElement, i: number, j: number): HTMLElement {
  const el = container.querySelector<HTMLElement>(`.pk-tile[data-i="${i}"][data-j="${j}"]`)
  if (!el) throw new Error(`no tile ${i},${j}`)
  return el
}

/** Presses the tile (i, j) the way a finger would: a pointerdown at its centre. */
export function tapTile(container: HTMLElement, i: number, j: number): void {
  const board = boardEl(container)
  const scale = Number(/scale\(([\d.]+)\)/.exec(board.style.transform)?.[1] ?? 1)
  fireEvent.pointerDown(board.parentElement as HTMLElement, {
    clientX: (i * 42 + 21) * scale,
    clientY: (j * 52 + 26) * scale,
  })
}

/** First pair of equal tiles that can be joined on `mat`. */
export function findPair(mat: number[][], cols: number, rows: number): [[number, number], [number, number]] {
  for (let i1 = 1; i1 <= cols; i1++) {
    for (let j1 = 1; j1 <= rows; j1++) {
      for (let i2 = 1; i2 <= cols; i2++) {
        for (let j2 = 1; j2 <= rows; j2++) {
          if ((i1 !== i2 || j1 !== j2) && mat[i1][j1] !== 0 && checkPath(mat, cols, rows, i1, j1, i2, j2)) {
            return [[i1, j1], [i2, j2]]
          }
        }
      }
    }
  }
  throw new Error('no connectable pair')
}

/**
 * Lets promises, effects and (fake) timers run. React only commits state inside act, so effects
 * that schedule timers need a few zero-length rounds before the clock is moved.
 */
export async function advance(ms: number): Promise<void> {
  for (let n = 0; n < 4; n++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
  }
  if (ms > 0) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  }
}

export function stat(container: HTMLElement, tone: 'level' | 'blood' | 'score' | 'best'): string {
  return container.querySelector(`.pk-stat--${tone} .pk-stat-v`)?.textContent ?? ''
}
