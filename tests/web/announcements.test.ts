import { describe, expect, it } from 'vitest'
import type { Announcement } from '../../src/shared/api'
import { countUnread, newestId } from '../../src/web/lib/announcements'

const a = (id: number): Announcement => ({ id, title: `t${id}`, body: '', publishedAt: id })

describe('announcement badge helpers', () => {
  it('counts only announcements newer than the seen marker', () => {
    const list = [a(5), a(4), a(3)]
    expect(countUnread(list, 0)).toBe(3)
    expect(countUnread(list, 4)).toBe(1)
    expect(countUnread(list, 5)).toBe(0)
    expect(countUnread([a(6), ...list], 5)).toBe(1)
  })

  it('finds the newest id regardless of order', () => {
    expect(newestId([])).toBe(0)
    expect(newestId([a(3), a(9), a(4)])).toBe(9)
  })
})
