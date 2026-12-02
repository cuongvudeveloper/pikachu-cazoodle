import { describe, expect, it } from 'vitest'
import type { LudoEvent } from '../../src/shared/games/ludo/types'
import { calloutFor, lastActionRolled, newEvents } from '../../src/web/games/ludo/announce'
import { seatProgress } from '../../src/web/games/ludo/TurnHud'

const roll = (user: string, v: number): LudoEvent => ({ type: 'roll', user, values: [v] })
const nameOf = (u: string) => u.toUpperCase()

describe('newEvents', () => {
  it('returns only the appended events', () => {
    const prev = [roll('a', 1), roll('b', 2)]
    const next = [...prev, roll('a', 6), { type: 'enter', user: 'a', horse: 0 } as LudoEvent]
    expect(newEvents(prev, next)).toEqual(next.slice(2))
  })

  it('handles a log trimmed from the front', () => {
    const prev = [roll('a', 1), roll('b', 2), roll('a', 3)]
    const next = [roll('b', 2), roll('a', 3), roll('b', 4)]
    expect(newEvents(prev, next)).toEqual([roll('b', 4)])
  })

  it('returns nothing for an unchanged log and everything for an unrelated one', () => {
    const log = [roll('a', 1)]
    expect(newEvents(log, log)).toEqual([])
    expect(newEvents([], log)).toEqual(log)
  })
})

describe('calloutFor', () => {
  it('prefers a capture over the move that caused it', () => {
    const events: LudoEvent[] = [
      { type: 'move', user: 'a', horse: 0, from: 1, to: 4, dir: 1 },
      { type: 'capture', user: 'a', victim: 'b', horse: 2 },
    ]
    expect(calloutFor(events, nameOf, 'b')).toMatchObject({ title: 'Đá ngựa!', tone: 'red', detail: 'A đá ngựa của bạn về chuồng' })
  })

  it('announces entering, home steps, extra rolls and lost turns', () => {
    expect(calloutFor([{ type: 'enter', user: 'a', horse: 1 }], nameOf, null)?.title).toBe('Xuất chuồng!')
    expect(calloutFor([{ type: 'home', user: 'a', horse: 0, step: 3 }], nameOf, null)?.title).toBe('Lên bậc 3!')
    expect(calloutFor([roll('a', 6), { type: 'extra', user: 'a' }], nameOf, null)?.title).toBe('Thêm lượt!')
    expect(calloutFor([{ type: 'pass', user: 'a', reason: 'timeout' }], nameOf, null)?.detail).toContain('Hết giờ')
  })

  it('stays quiet for plain rolls and moves', () => {
    expect(calloutFor([roll('a', 3)], nameOf, null)).toBeNull()
    expect(calloutFor([{ type: 'move', user: 'a', horse: 0, from: 1, to: 4, dir: 1 }], nameOf, null)).toBeNull()
  })
})

describe('seatProgress', () => {
  it('is 0 with every horse in the stable and 1 once all stand on step 3+', () => {
    expect(seatProgress([-1, -1, -1, -1])).toBe(0)
    expect(seatProgress([58, 59, 60, 61])).toBe(1)
    expect(seatProgress([28, -1, -1, -1])).toBeGreaterThan(0)
  })
})

describe('lastActionRolled', () => {
  const pass = (reason: 'no_move' | 'extra_cap' | 'timeout'): LudoEvent => ({ type: 'pass', user: 'a', reason })
  it('is true for a plain roll', () => expect(lastActionRolled([roll('a', 3)])).toBe(true))
  it('is true for a roll with no legal move', () => expect(lastActionRolled([roll('a', 3), pass('no_move')])).toBe(true))
  it('is true for a roll that earns or caps an extra roll', () => {
    expect(lastActionRolled([roll('a', 6), { type: 'extra', user: 'a' }])).toBe(true)
    expect(lastActionRolled([roll('a', 6), pass('no_move'), pass('extra_cap')])).toBe(true)
  })
  it('is false after a move or a timeout', () => {
    expect(lastActionRolled([roll('a', 6), { type: 'enter', user: 'a', horse: 0 }, { type: 'extra', user: 'a' }])).toBe(false)
    expect(lastActionRolled([roll('a', 3), pass('timeout')])).toBe(false)
    expect(lastActionRolled([])).toBe(false)
  })
})
