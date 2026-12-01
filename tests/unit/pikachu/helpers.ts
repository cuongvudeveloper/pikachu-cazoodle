// Shared deterministic helpers for the Pikachu differential tests.
import { createSeededRandom } from '../../../src/shared/games/pikachu/board'

/** A fresh deterministic rng; two calls with the same seed yield the same sequence. */
export function rngOf(seed: number): () => number {
  return createSeededRandom(seed)
}

/** Random integer in [0, n). */
export function intBelow(rng: () => number, n: number): number {
  return Math.floor(rng() * n)
}

/** Deep copy of a matrix. */
export function copy(m: number[][]): number[][] {
  return m.map((col) => col.slice())
}

/** Removes `count` random tiles of a board in place (the legacy removal is by value, 0 = empty). */
export function removeRandomTiles(a: number[][], cols: number, rows: number, count: number, rng: () => number): void {
  for (let n = 0; n < count; n++) {
    const i = 1 + intBelow(rng, cols)
    const j = 1 + intBelow(rng, rows)
    a[i][j] = 0
  }
}
