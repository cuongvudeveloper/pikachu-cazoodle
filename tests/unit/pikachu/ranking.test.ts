import { describe, expect, it } from 'vitest'
import { rankPikachu } from '../../../src/shared/games/pikachu/ranking'

const p = (username: string, score?: number, level?: number) => ({
  username,
  progress: score === undefined && level === undefined ? null : { score, level },
})

describe('rankPikachu', () => {
  it('orders by score, then level, then username', () => {
    const out = rankPikachu([p('carol', 100, 3), p('alice', 300, 1), p('bob', 100, 5), p('dave', 100, 5)])
    expect(out.map((r) => [r.item.username, r.rank])).toEqual([
      ['alice', 1],
      ['bob', 2], // bob and dave tie on score and level
      ['dave', 2],
      ['carol', 4],
    ])
  })

  it('uses competition ranking: ties share the rank and the next rank skips', () => {
    const out = rankPikachu([p('a', 500, 2), p('b', 500, 2), p('c', 500, 2), p('d', 100, 9)])
    expect(out.map((r) => r.rank)).toEqual([1, 1, 1, 4])
  })

  it('does not tie when only the score or only the level is equal', () => {
    const out = rankPikachu([p('a', 500, 3), p('b', 500, 2), p('c', 400, 2)])
    expect(out.map((r) => r.rank)).toEqual([1, 2, 3])
  })

  it('breaks ties on username ascending inside a shared rank', () => {
    const out = rankPikachu([p('zed', 10, 1), p('amy', 10, 1)])
    expect(out.map((r) => r.item.username)).toEqual(['amy', 'zed'])
    expect(out.map((r) => r.rank)).toEqual([1, 1])
  })

  it('treats missing progress as score 0, level 1', () => {
    const out = rankPikachu([p('nobody'), p('zero', 0, 1), p('some', 1, 1)])
    expect(out.map((r) => [r.item.username, r.rank])).toEqual([['some', 1], ['nobody', 2], ['zero', 2]])
    expect(rankPikachu([p('x', undefined, 4), p('y')]).map((r) => r.item.username)).toEqual(['x', 'y'])
  })

  it('ranks negative scores below zero and handles an empty list', () => {
    expect(rankPikachu([p('a', -50, 9), p('b', 0, 1)]).map((r) => r.item.username)).toEqual(['b', 'a'])
    expect(rankPikachu([])).toEqual([])
  })

  it('does not mutate its input and keeps extra fields', () => {
    const input = [{ ...p('b', 1, 1), extra: 7 }, { ...p('a', 2, 1), extra: 8 }]
    const snapshot = JSON.stringify(input)
    const out = rankPikachu(input)
    expect(JSON.stringify(input)).toBe(snapshot)
    expect(out[0].item.extra).toBe(8)
  })

  it('scales to a full room of 20', () => {
    const list = Array.from({ length: 20 }, (_, i) => p(`user${String(i).padStart(2, '0')}`, (i % 5) * 100, 1 + (i % 3)))
    const out = rankPikachu(list)
    expect(out).toHaveLength(20)
    for (let i = 1; i < out.length; i++) expect(out[i].rank).toBeGreaterThanOrEqual(out[i - 1].rank)
  })
})
