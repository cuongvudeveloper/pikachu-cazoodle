// Imperative DOM layer for one Pikachu board. A board has up to 288 children and changes many
// times per second, so React never renders the tiles: this class owns them and the session (or a
// read-only spectator card) drives it. Internal coordinates are the original ones (tile 42 x 52,
// padded grid) and the whole board is scaled with CSS `transform: scale()`.
import { PH, PW } from '../../../shared/games/pikachu/engine'
import type { Point } from '../../../shared/games/pikachu/engine'
import { COLOR_STEPS, timeColor } from './timeBar'

/** Width of one sprite icon (a tile is 42 x 52 with a 1 px border around a 40 x 50 icon). */
const ICON_W = 40
/** Never blow the board up beyond this on big screens. */
export const MAX_SCALE = 1.35
const TRACK_THICK = 8
const LANDSCAPE_PHONE = '(orientation: landscape) and (max-height: 560px)'

export interface Cell {
  i: number
  j: number
}

export interface BoardElements {
  stage: HTMLElement
  wrap: HTMLElement
  board: HTMLElement
  /** The level timer track (absent on spectator cards). */
  track: HTMLElement | null
  fill: HTMLElement | null
}

export interface BoardViewOptions {
  maxScale?: number
  /** 'contain' fits the stage box; 'width' fits the stage width and lets the height follow. */
  fit?: 'contain' | 'width'
}

export class BoardView {
  cols = 0
  rows = 0
  scale = 1
  /** Called after the stage changed size (the board is already re-laid out). */
  onResize: (() => void) | null = null

  private cells: Array<Array<HTMLElement | null>> = []
  private lines: HTMLElement[] = []
  private selected: HTMLElement | null = null
  private hinted = new Set<HTMLElement>()
  private observer: ResizeObserver | null = null
  private lastStageW = -1
  private lastLabel = ''
  private lastStep = -1
  private readonly maxScale: number
  private readonly fit: 'contain' | 'width'

  constructor(
    private readonly els: BoardElements,
    options: BoardViewOptions = {},
  ) {
    this.maxScale = options.maxScale ?? MAX_SCALE
    this.fit = options.fit ?? 'contain'
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => {
        const w = this.els.stage.clientWidth
        if (this.fit === 'width' && w === this.lastStageW) return
        this.lastStageW = w
        this.layout()
        this.onResize?.()
      })
      this.observer.observe(els.stage)
    }
  }

  destroy(): void {
    this.observer?.disconnect()
    this.observer = null
    this.onResize = null
  }

  stageSize(): { w: number; h: number } {
    return { w: this.els.stage.clientWidth, h: this.els.stage.clientHeight }
  }

  // ---- construction --------------------------------------------------------------------------

  /** Rebuilds the tile grid for a new size (all tiles start hidden). */
  build(cols: number, rows: number): void {
    this.cols = cols
    this.rows = rows
    const { board } = this.els
    board.textContent = ''
    this.lines = []
    this.selected = null
    this.hinted.clear()
    this.cells = Array.from({ length: cols + 2 }, () => new Array<HTMLElement | null>(rows + 2).fill(null))

    const frag = document.createDocumentFragment()
    for (let n = 0; n < 3; n++) {
      const line = document.createElement('div')
      line.className = 'pk-line'
      this.lines.push(line)
      frag.appendChild(line)
    }
    for (let i = 1; i <= cols; i++) {
      for (let j = 1; j <= rows; j++) {
        const tile = document.createElement('div')
        tile.className = 'pk-tile is-hidden'
        tile.style.left = `${i * PW}px`
        tile.style.top = `${j * PH}px`
        tile.dataset.i = String(i)
        tile.dataset.j = String(j)
        this.cells[i][j] = tile
        frag.appendChild(tile)
      }
    }
    board.appendChild(frag)
    this.layout()
  }

  /** Scales the board into the stage and places the timer track in the board's border strip. */
  layout(): void {
    if (this.cols === 0) return
    const { stage, wrap, board, track } = this.els
    const bw = (this.cols + 2) * PW
    const bh = (this.rows + 2) * PH
    const aw = stage.clientWidth
    const ah = stage.clientHeight

    let scale = this.fit === 'width' ? Math.min(aw / bw, this.maxScale) : Math.min(aw / bw, ah / bh, this.maxScale)
    if (!Number.isFinite(scale) || scale <= 0) scale = 1
    this.scale = scale

    board.style.width = `${bw}px`
    board.style.height = `${bh}px`
    board.style.transform = `scale(${scale})`
    wrap.style.width = `${Math.round(bw * scale)}px`
    wrap.style.height = `${Math.round(bh * scale)}px`

    if (!track) return
    // The track lives in the empty one-tile ring around the tiles. It is absolutely positioned, so
    // it takes no layout space and does not disturb the measurements used to pick the board size.
    const tileX = PW * scale
    const tileY = PH * scale
    const gapIn = (ring: number) =>
      Math.max(6, Math.min(30, Math.round(ring * 0.45), Math.round(ring - TRACK_THICK - 4)))
    const vertical =
      typeof window.matchMedia === 'function' && window.matchMedia(LANDSCAPE_PHONE).matches
    track.classList.toggle('is-vertical', vertical)
    if (vertical) {
      track.style.left = `${Math.round(tileX - gapIn(tileX) - TRACK_THICK)}px`
      track.style.top = `${Math.round(tileY)}px`
      track.style.width = ''
      track.style.height = `${Math.round(this.rows * PH * scale)}px`
    } else {
      track.style.left = `${Math.round(tileX)}px`
      track.style.top = `${Math.round(tileY - gapIn(tileY) - TRACK_THICK)}px`
      track.style.width = `${Math.round(this.cols * PW * scale)}px`
      track.style.height = ''
    }
  }

  // ---- tiles ---------------------------------------------------------------------------------

  /** Shows `mat` (rows of tile kinds, 0 = empty); clears selection and hint marks. */
  setMatrix(mat: number[][]): void {
    this.selected = null
    this.hinted.clear()
    for (let i = 1; i <= this.cols; i++) {
      for (let j = 1; j <= this.rows; j++) {
        const el = this.cells[i]?.[j]
        if (!el) continue
        el.classList.remove('is-sel', 'is-hint')
        const v = mat[i]?.[j] ?? 0
        if (v === 0) {
          el.classList.add('is-hidden')
        } else {
          el.classList.remove('is-hidden')
          el.style.backgroundPosition = `${-(v - 1) * ICON_W}px 0`
        }
      }
    }
  }

  private tile(c: Cell): HTMLElement | null {
    return this.cells[c.i]?.[c.j] ?? null
  }

  /** Marks one tile as the selection (null clears it). */
  select(cell: Cell | null): void {
    this.selected?.classList.remove('is-sel')
    this.selected = cell ? this.tile(cell) : null
    this.selected?.classList.add('is-sel')
  }

  hide(cell: Cell): void {
    const el = this.tile(cell)
    if (!el) return
    el.classList.remove('is-sel', 'is-hint')
    el.classList.add('is-hidden')
    this.hinted.delete(el)
  }

  setHint(cells: Cell[]): void {
    this.clearHints()
    for (const c of cells) {
      const el = this.tile(c)
      if (!el) continue
      el.classList.add('is-hint')
      this.hinted.add(el)
    }
  }

  clearHints(): void {
    for (const el of this.hinted) el.classList.remove('is-hint')
    this.hinted.clear()
  }

  // ---- connecting path -----------------------------------------------------------------------

  /** Draws up to three segments between tile centres (legacy `drawPath`). */
  drawPath(path: Point[]): void {
    this.hideLines()
    const centre = (p: Point): Point => ({ x: p.x * PW + PW / 2, y: p.y * PH + PH / 2 })
    let from = path[0]
    for (let n = 1; n < path.length && n <= 3; n++) {
      const to = path[n]
      const a = centre(from)
      const b = centre(to)
      const line = this.lines[n - 1]
      if (!line) break
      line.style.left = `${Math.min(a.x, b.x) - 2}px`
      line.style.top = `${Math.min(a.y, b.y) - 2}px`
      line.style.width = `${Math.abs(a.x - b.x) + 4}px`
      line.style.height = `${Math.abs(a.y - b.y) + 4}px`
      line.style.visibility = 'visible'
      from = to
    }
  }

  hideLines(): void {
    for (const line of this.lines) line.style.visibility = 'hidden'
  }

  // ---- timer ---------------------------------------------------------------------------------

  /** `fraction` of the level time left (0..1) and the "m:ss" text for the tooltip / aria label. */
  setTime(fraction: number, label: string): void {
    const { track, fill } = this.els
    if (!track || !fill) return
    const pct = Math.min(1, Math.max(0, fraction))
    fill.style.setProperty('--pct', pct.toFixed(4))
    if (label !== this.lastLabel) {
      this.lastLabel = label
      const text = `Thời gian còn lại ${label}`
      track.title = text
      track.setAttribute('aria-label', text)
      track.setAttribute('aria-valuenow', String(Math.round(pct * 100)))
    }
    const step = Math.round(pct * COLOR_STEPS)
    if (step !== this.lastStep) {
      this.lastStep = step
      fill.style.setProperty('--fill', timeColor(step / COLOR_STEPS))
    }
  }

  // ---- hit testing ---------------------------------------------------------------------------

  /** Tile under a viewport point, or null when it falls in the border ring. */
  cellAt(clientX: number, clientY: number): Cell | null {
    const r = this.els.board.getBoundingClientRect()
    const i = Math.floor((clientX - r.left) / (PW * this.scale))
    const j = Math.floor((clientY - r.top) / (PH * this.scale))
    return i >= 1 && i <= this.cols && j >= 1 && j <= this.rows ? { i, j } : null
  }
}
