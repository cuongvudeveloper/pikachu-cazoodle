// Pure Pikachu board algorithms, ported one-to-one from the original client (pikachu.js at commit
// 1295f1f). Iteration orders and random-number consumption are identical, so for the same `rng`
// sequence every function returns exactly what the original returned (tests/unit/pikachu verifies
// this against the frozen oracle in tests/legacy).
//
// A board is a (cols + 2) x (rows + 2) matrix indexed [i][j] (i = column, j = row). The one-tile
// border lets connecting paths run around the outside. 0 = empty, 1..36 = tile kind.
// Pure module: no DOM, no Workers globals; randomness is injected.

/** Random source in [0, 1). */
export type Rng = () => number

export interface Point {
  x: number
  y: number
}

/** Hint result: the two tiles are (x, y) and (width, height) (the legacy `Rect` reuse). */
export interface HintRect {
  x: number
  y: number
  width: number
  height: number
}

/** Tile cell size of the original coordinate system (a grid cell is 42 x 52 internal units). */
export const PW = 42
export const PH = 52

export interface BoardSize {
  cols: number
  rows: number
}

/**
 * Selectable board sizes. Constraint: cols * rows divisible by 4 and at most 36 tile kinds
 * (cols * rows / 4 <= 36). Portrait presets hold more tiles at the same cell size on phones.
 */
export const PRESETS: ReadonlyArray<readonly [number, number]> = (
  [
    [16, 9], // 144 desktop
    [10, 12], [8, 14], // 120 / 112 portrait phone
    [14, 8], // 112
    [12, 9], [9, 12], // 108
    [16, 6], [12, 8], [8, 12],
    [10, 8], [8, 10],
    [8, 9], [6, 12],
    [12, 5], // 60 landscape phone
    [8, 7], [8, 6], [6, 6],
  ] as const
).filter(([c, r]) => (c * r) % 4 === 0 && (c * r) / 4 <= 36)

const UU = [0, 0, 1, -1]
const VV = [1, -1, 0, 0]

function rnd(rng: Rng, n: number): number {
  return Math.floor(rng() * n)
}

/** Empty (cols + 2) x (rows + 2) matrix. */
export function newMatrix(cols: number, rows: number): number[][] {
  const mi = cols + 2
  const mj = rows + 2
  const a: number[][] = new Array(mi)
  for (let i = 0; i < mi; i++) {
    a[i] = new Array(mj)
    for (let j = 0; j < mj; j++) a[i][j] = 0
  }
  return a
}

/** Legacy getNewMatrix: four tiles of each kind placed on random free cells. */
export function generateBoard(cols: number, rows: number, rng: Rng): number[][] {
  const a = newMatrix(cols, rows)
  const total = cols * rows
  const kinds = total / 4
  let remain = total
  for (let k = 1; k <= kinds; k++) {
    for (let t = 0; t < 4; t++) {
      let key = rnd(rng, remain--) + 1
      let placed = false
      for (let i = 1; i <= cols && !placed; i++) {
        for (let j = 1; j <= rows; j++) {
          if (a[i][j] === 0 && --key === 0) {
            a[i][j] = k
            placed = true
            break
          }
        }
      }
    }
  }
  return a
}

function inside(mi: number, mj: number, i: number, j: number): boolean {
  return i >= 0 && i < mi && j >= 0 && j < mj
}

function swap(a: number[][], i1: number, j1: number, i2: number, j2: number): void {
  const t = a[i1][j1]
  a[i1][j1] = a[i2][j2]
  a[i2][j2] = t
}

/** BFS with at most two turns. Returns the connecting points (end first) or null. */
export function checkPath(
  a: number[][],
  cols: number,
  rows: number,
  i1: number,
  j1: number,
  i2: number,
  j2: number
): Point[] | null {
  if (i1 === i2 && j1 === j2) return null
  if (a[i1][j1] === 0 || a[i2][j2] === 0) return null
  if (a[i1][j1] !== a[i2][j2]) return null

  const mi = cols + 2
  const mj = rows + 2
  const cap = mi * mj + 4
  const qx = new Array<number>(cap).fill(0)
  const qy = new Array<number>(cap).fill(0)
  const dadX: number[][] = new Array(mi)
  const dadY: number[][] = new Array(mi)
  const count: number[][] = new Array(mi)
  for (let i = 0; i < mi; i++) {
    dadX[i] = new Array(mj).fill(-1)
    dadY[i] = new Array(mj).fill(-1)
    count[i] = new Array(mj).fill(0)
  }

  let first = 0
  let last = 0
  qx[0] = i1
  qy[0] = j1
  dadX[i1][j1] = -2

  const canGo: boolean[] = []
  const p: number[] = []
  const q: number[] = []
  while (first <= last) {
    const i = qx[first]
    const j = qy[first]
    first++
    for (let t = 0; t < 4; t++) {
      canGo[t] = true
      p[t] = i
      q[t] = j
    }
    do {
      for (let t = 0; t < 4; t++) {
        if (!canGo[t]) continue
        p[t] += UU[t]
        q[t] += VV[t]
        if (!inside(mi, mj, p[t], q[t])) {
          canGo[t] = false
          continue
        }
        if (p[t] === i2 && q[t] === j2) {
          dadX[p[t]][q[t]] = i
          dadY[p[t]][q[t]] = j
          return buildPath(dadX, dadY, i2, j2)
        }
        if (a[p[t]][q[t]] > 0) {
          canGo[t] = false
          continue
        }
        if (dadX[p[t]][q[t]] !== -1) continue
        if (count[i][j] === 2) continue
        last++
        qx[last] = p[t]
        qy[last] = q[t]
        dadX[p[t]][q[t]] = i
        dadY[p[t]][q[t]] = j
        count[p[t]][q[t]] = count[i][j] + 1
      }
    } while (canGo[0] || canGo[1] || canGo[2] || canGo[3])
  }
  return null
}

function buildPath(dadX: number[][], dadY: number[][], i: number, j: number): Point[] {
  const list: Point[] = []
  do {
    list.push({ x: i, y: j })
    const p = dadX[i][j]
    const q = dadY[i][j]
    i = p
    j = q
  } while (i !== -2)
  return list
}

/** First reachable tile of the same kind as (i1, j1), or null. */
export function findTwin(a: number[][], cols: number, rows: number, i1: number, j1: number): Point | null {
  const mi = cols + 2
  const mj = rows + 2
  const cap = mi * mj + 4
  const qx = new Array<number>(cap).fill(0)
  const qy = new Array<number>(cap).fill(0)
  const cx: boolean[][] = new Array(mi)
  const count: number[][] = new Array(mi)
  for (let i = 0; i < mi; i++) {
    cx[i] = new Array(mj).fill(true)
    count[i] = new Array(mj).fill(0)
  }

  let first = 0
  let last = 0
  qx[0] = i1
  qy[0] = j1
  cx[i1][j1] = false

  const canGo: boolean[] = []
  const p: number[] = []
  const q: number[] = []
  while (first <= last) {
    const i = qx[first]
    const j = qy[first]
    first++
    for (let t = 0; t < 4; t++) {
      canGo[t] = true
      p[t] = i
      q[t] = j
    }
    do {
      for (let t = 0; t < 4; t++) {
        if (!canGo[t]) continue
        p[t] += UU[t]
        q[t] += VV[t]
        if (!inside(mi, mj, p[t], q[t])) {
          canGo[t] = false
          continue
        }
        if (a[p[t]][q[t]] === a[i1][j1] && cx[p[t]][q[t]]) return { x: p[t], y: q[t] }
        if (a[p[t]][q[t]] > 0) {
          canGo[t] = false
          continue
        }
        if (!cx[p[t]][q[t]]) continue
        if (count[i][j] === 2) continue
        last++
        qx[last] = p[t]
        qy[last] = q[t]
        cx[p[t]][q[t]] = false
        count[p[t]][q[t]] = count[i][j] + 1
      }
    } while (canGo[0] || canGo[1] || canGo[2] || canGo[3])
  }
  return null
}

/** True when no pair can be connected (deadlock). */
export function isEnd(a: number[][], cols: number, rows: number): boolean {
  for (let i = 1; i <= cols; i++) {
    for (let j = 1; j <= rows; j++) {
      if (a[i][j] > 0 && findTwin(a, cols, rows, i, j) !== null) return false
    }
  }
  return true
}

/** Random permutation of 0..n-1 (consumes n rng values). */
export function permutation(n: number, rng: Rng): number[] {
  const a: number[] = new Array(n)
  for (let i = 0; i < n; i++) a[i] = n
  let j = n
  for (let i = 0; i < n; i++) {
    let k = rnd(rng, j--) + 1
    let t = 0
    while (k > 0) {
      if (a[t++] === n) k--
    }
    a[t - 1] = i
  }
  return a
}

/** Shuffles a[0..n-1] in place. */
export function mixArray(a: number[], n: number, rng: Rng): void {
  const b = permutation(n, rng)
  const c: number[] = []
  for (let i = 0; i < n; i++) c[i] = a[b[i]]
  for (let i = 0; i < n; i++) a[i] = c[i]
}

/** Shuffles two parallel arrays with the same permutation. */
export function mixPair(a: number[], aa: number[], n: number, rng: Rng): void {
  const b = permutation(n, rng)
  const c: number[] = []
  for (let i = 0; i < n; i++) c[i] = a[b[i]]
  for (let i = 0; i < n; i++) a[i] = c[i]
  for (let i = 0; i < n; i++) c[i] = aa[b[i]]
  for (let i = 0; i < n; i++) aa[i] = c[i]
}

/** Finds a connectable pair on a random scan order of the live tiles; the tiles are (x, y), (width, height). */
export function findCheat(a: number[][], cols: number, rows: number, rng: Rng): HintRect | null {
  const b: number[] = []
  const c: number[] = []
  let k = 0
  for (let i = 1; i <= cols; i++) {
    for (let j = 1; j <= rows; j++) {
      if (a[i][j] > 0) {
        b[k] = i
        c[k] = j
        k++
      }
    }
  }
  mixPair(b, c, k, rng)
  for (let i = 0; i < k - 1; i++) {
    for (let j = k - 1; j > i; j--) {
      if (checkPath(a, cols, rows, b[i], c[i], b[j], c[j]) !== null) {
        return { x: b[i], y: c[i], width: b[j], height: c[j] }
      }
    }
  }
  return null
}

/** Shuffles the live tiles in place, guaranteeing at least one connectable pair when possible. */
export function repairMatrix(a: number[][], cols: number, rows: number, rng: Rng): void {
  const mi = cols + 2
  const mj = rows + 2
  const b: number[] = []
  let k = 0
  for (let i = 1; i <= cols; i++) {
    for (let j = 1; j <= rows; j++) {
      if (a[i][j] > 0) b[k++] = a[i][j]
    }
  }
  if (k < 2) return

  mixArray(b, k, rng)
  k = 0
  for (let i = 1; i <= cols; i++) {
    for (let j = 1; j <= rows; j++) {
      if (a[i][j] > 0) a[i][j] = b[k++]
    }
  }

  const tmp = newMatrix(cols, rows)
  for (let i = 0; i < mi; i++) {
    for (let j = 0; j < mj; j++) tmp[i][j] = a[i][j] > 0 ? 1 : 0
  }

  const rect = findCheat(tmp, cols, rows, rng)
  if (!rect) return

  let u = 0
  let v = 0
  let found = false
  for (let i = 1; i <= cols && !found; i++) {
    for (let j = 1; j <= rows; j++) {
      if ((i !== rect.x || j !== rect.y) && a[i][j] === a[rect.x][rect.y]) {
        u = i
        v = j
        found = true
        break
      }
    }
  }
  if (found) swap(a, rect.width, rect.height, u, v)
}

/** Gravity inside a zone: tiles slide one step at a time along direction `vec` until stable. */
export function fixZone(
  a: number[][],
  cols: number,
  rows: number,
  i1: number,
  j1: number,
  i2: number,
  j2: number,
  vec: number
): void {
  let stop: boolean
  do {
    stop = true
    for (let i = i1; i <= i2; i++) {
      for (let j = j1; j <= j2; j++) {
        if (a[i][j] > 0) {
          const p = i + UU[vec]
          const q = j + VV[vec]
          if (p >= 1 && p <= cols && q >= 1 && q <= rows && a[p][q] === 0) {
            swap(a, i, j, p, q)
            stop = false
          }
        }
      }
    }
  } while (!stop)
}

/** Level gravity: from level 2 the tiles are pushed to one side after every match (cycle of 9). */
export function fixMatrix(a: number[][], cols: number, rows: number, level: number): void {
  const hc = Math.floor(cols / 2)
  const hr = Math.ceil(rows / 2)
  const t = ((level - 1) % 9) + 1
  if (t === 1) return
  if (t === 2) fixZone(a, cols, rows, 1, 1, cols, rows, 0)
  else if (t === 3) fixZone(a, cols, rows, 1, 1, cols, rows, 1)
  else if (t === 4) fixZone(a, cols, rows, 1, 1, cols, rows, 3)
  else if (t === 5) fixZone(a, cols, rows, 1, 1, cols, rows, 2)
  else if (t === 6) {
    fixZone(a, cols, rows, 1, hr, cols, rows, 0)
    fixZone(a, cols, rows, 1, 1, cols, hr - 1, 1)
  } else if (t === 7) {
    fixZone(a, cols, rows, 1, hr, cols, rows, 1)
    fixZone(a, cols, rows, 1, 1, cols, hr - 1, 0)
  } else if (t === 8) {
    fixZone(a, cols, rows, 1, 1, hc, rows, 3)
    fixZone(a, cols, rows, hc + 1, 1, cols, rows, 2)
  } else if (t === 9) {
    fixZone(a, cols, rows, 1, 1, hc, rows, 2)
    fixZone(a, cols, rows, hc + 1, 1, cols, rows, 3)
  }
}

/**
 * Pure version of the original chooseSize() auto branch. `availW`/`availH` are the stage size in
 * CSS pixels (clamped to at least 120). Picks the preset with the MOST tiles whose cell is still
 * tappable (30 px for touch, 24 px otherwise); ties go to the bigger cell; when none fits, the
 * preset with the biggest cell.
 */
export function chooseBoardSize(availW: number, availH: number, coarsePointer: boolean): BoardSize {
  const aw = Math.max(availW, 120)
  const ah = Math.max(availH, 120)
  const minPiece = coarsePointer ? 30 : 24

  let pick: readonly [number, number] | null = null
  let pickCount = -1
  let pickSize = -1
  let fallback: readonly [number, number] | null = null
  let fallbackSize = -1

  for (const preset of PRESETS) {
    const [c, r] = preset
    const k = Math.min(aw / ((c + 2) * PW), ah / ((r + 2) * PH))
    const size = k * PW
    const count = c * r
    if (size >= minPiece && (count > pickCount || (count === pickCount && size > pickSize))) {
      pick = preset
      pickCount = count
      pickSize = size
    }
    if (size > fallbackSize) {
      fallbackSize = size
      fallback = preset
    }
  }
  const chosen = pick ?? fallback ?? PRESETS[0]
  return { cols: chosen[0], rows: chosen[1] }
}
