import { describe, expect, it } from 'vitest'
import { LUDO_GATE, LUDO_HOME_START, LUDO_TRACK_LENGTH } from '../../src/shared/games/ludo/types'
import {
  GRID,
  centerTriangle,
  gateSquare,
  homeCell,
  positionCell,
  positionPoint,
  ringCell,
  ringIndex,
  rotateCell,
  rotatePoint,
  spotKey,
  stableBlock,
  stableSlot,
  startSquare,
  viewQuarter,
} from '../../src/web/games/ludo/geometry'

const key = (c: { col: number; row: number }) => `${c.col},${c.row}`
const VIEWS = [0, 1, 2, 3]

describe('ludo geometry (56 squares, 6 home steps)', () => {
  it('maps every track square to a distinct cell, adjacent to the next one', () => {
    for (const view of VIEWS) {
      const cells = Array.from({ length: LUDO_TRACK_LENGTH }, (_, i) => ringCell(i, view))
      expect(new Set(cells.map(key)).size).toBe(56)
      cells.forEach((c, i) => {
        const next = cells[(i + 1) % 56]
        expect(Math.abs(c.col - next.col) + Math.abs(c.row - next.row)).toBe(1)
      })
    }
  })

  it('matches the reference layout (seat 1 viewer: no extra turn)', () => {
    const at = (abs: number) => key(ringCell(abs, 1))
    // (row, col) in the reference: starts (0,6) (8,0) (14,8) (6,14); gates (0,7) (7,0) (14,7) (7,14)
    expect([0, 1, 2, 3].map(startSquare).map(at)).toEqual(['6,0', '0,8', '8,14', '14,6'])
    expect([0, 1, 2, 3].map(gateSquare).map(at)).toEqual(['7,0', '0,7', '7,14', '14,7'])
    expect(gateSquare(0)).toBe(55)
  })

  it('has 6 distinct home cells per seat, running from the gate towards the centre', () => {
    for (const view of VIEWS) {
      const all = new Set<string>()
      for (const seat of VIEWS) {
        const cells = Array.from({ length: 6 }, (_, k) => homeCell(seat, k, view))
        cells.forEach((c) => all.add(key(c)))
        const gate = ringCell(gateSquare(seat), view)
        expect(Math.abs(gate.col - cells[0].col) + Math.abs(gate.row - cells[0].row)).toBe(1)
        for (let k = 1; k < 6; k++) expect(Math.abs(cells[k].col - cells[k - 1].col) + Math.abs(cells[k].row - cells[k - 1].row)).toBe(1)
        const last = cells[5]
        expect(Math.max(Math.abs(last.col - 7), Math.abs(last.row - 7))).toBe(1)
      }
      expect(all.size).toBe(24)
      for (let i = 0; i < 56; i++) expect(all.has(key(ringCell(i, view)))).toBe(false)
    }
  })

  it('puts every start square next to its stable and keeps stables off the track', () => {
    for (const view of VIEWS) {
      for (const seat of VIEWS) {
        const start = positionCell(seat, 0, view)!
        const block = stableBlock(seat, view)
        const dx = Math.max(block.col - start.col, 0, start.col - (block.col + block.size - 1))
        const dy = Math.max(block.row - start.row, 0, start.row - (block.row + block.size - 1))
        expect(dx + dy).toBe(1)
        expect(ringIndex(seat, 0)).toBe(seat * 14)
        for (let h = 0; h < 4; h++) {
          const p = stableSlot(seat, h, view)
          expect(p.x).toBeGreaterThan(block.col)
          expect(p.x).toBeLessThan(block.col + block.size)
          expect(p.y).toBeGreaterThan(block.row)
          expect(p.y).toBeLessThan(block.row + block.size)
        }
      }
    }
  })

  it('shows the viewer stable bottom-left', () => {
    for (const view of VIEWS) expect(stableBlock(view, view)).toEqual({ col: 0, row: 9, size: 6 })
  })

  it('rotates cells and points counter-clockwise by quarter turns', () => {
    expect(rotateCell({ col: 7, row: 0 }, 1)).toEqual({ col: 0, row: 7 })
    expect(rotateCell({ col: 3, row: 5 }, 4)).toEqual({ col: 3, row: 5 })
    expect(rotateCell({ col: 3, row: 5 }, -1)).toEqual(rotateCell({ col: 3, row: 5 }, 3))
    expect(rotatePoint({ x: 7.5, y: 0.5 }, 1)).toEqual({ x: 0.5, y: 7.5 })
    expect(rotatePoint({ x: 2, y: 2 }, 4)).toEqual({ x: 2, y: 2 })
    expect(viewQuarter(1, 1)).toBe(1)
    expect(viewQuarter(0, 1)).toBe(0)
  })

  it('positions: stable has no cell, track and home map, out of range is null', () => {
    expect(positionCell(0, -1, 0)).toBeNull()
    expect(positionCell(0, LUDO_GATE, 1)).toEqual(ringCell(55, 1))
    expect(positionCell(2, LUDO_HOME_START, 0)).toEqual(homeCell(2, 0, 0))
    expect(positionCell(2, LUDO_HOME_START + 5, 0)).toEqual(homeCell(2, 5, 0))
    expect(positionCell(2, 62, 0)).toBeNull()
    expect(positionPoint(0, -1, 3, 0)).toEqual(stableSlot(0, 3, 0))
    expect(positionPoint(0, 0, 0, 0)).toEqual({ x: positionCell(0, 0, 0)!.col + 0.5, y: positionCell(0, 0, 0)!.row + 0.5 })
    expect(spotKey(0, -1, 2, 0)).toBe('stable:0:2')
    expect(spotKey(0, 3, 2, 0)).toBe(key(positionCell(0, 3, 0)!))
  })

  it('draws one centre triangle per seat, each different', () => {
    expect(new Set(VIEWS.map((s) => centerTriangle(s, 0))).size).toBe(4)
    expect(GRID).toBe(15)
  })
})
