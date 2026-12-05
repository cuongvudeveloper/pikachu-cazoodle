import { describe, expect, it } from 'vitest'
import { createTyphuState } from '../../src/shared/games/typhu/engine'
import { parseTyphuSettings } from '../../src/shared/games/typhu/settings'
import { colorDistance, distinctColors, money, rentTag, rollRisk, setOf, totalChance } from '../../src/web/games/typhu/model'

const fresh = () => createTyphuState(parseTyphuSettings({}), ['a', 'b'], 0, () => 0)

describe('Cờ tỷ phú hints', () => {
  it('dice totals add up to 100%', () => {
    let sum = 0
    for (let t = 2; t <= 12; t++) sum += totalChance(t)
    expect(sum).toBeCloseTo(100)
    expect(totalChance(7)).toBeCloseTo(100 / 6)
  })

  it('lists the sets of lots, stations and utilities', () => {
    expect(setOf(1)).toEqual([1, 3])
    expect(setOf(5)).toEqual([5, 15, 25, 35])
    expect(setOf(12)).toEqual([12, 28])
    expect(setOf(0)).toEqual([])
  })

  it('tags owned squares with what landing there costs', () => {
    const state = fresh()
    expect(rentTag(state, 1)).toBeNull()
    state.deeds[6] = { owner: 'b', houses: 3, mortgaged: false }
    state.deeds[8] = { owner: 'b', houses: 0, mortgaged: true }
    state.deeds[5] = { owner: 'b', houses: 0, mortgaged: false }
    state.deeds[12] = { owner: 'b', houses: 0, mortgaged: false }
    expect(rentTag(state, 6)).toBe(money(270))
    expect(rentTag(state, 8)).toBeNull()
    expect(rentTag(state, 5)).toBe(money(25))
    expect(rentTag(state, 12)).toBe('×4')
    state.deeds[28] = { owner: 'b', houses: 0, mortgaged: false }
    expect(rentTag(state, 12)).toBe('×10')
  })

  it('counts only rent squares of other players in reach', () => {
    const state = fresh()
    expect(rollRisk(state, 'a')).toEqual({ chance: 0, worst: null })
    state.deeds[6] = { owner: 'b', houses: 3, mortgaged: false }
    state.deeds[8] = { owner: 'b', houses: 0, mortgaged: true }
    state.deeds[9] = { owner: 'a', houses: 0, mortgaged: false }
    const risk = rollRisk(state, 'a')
    expect(risk.chance).toBeCloseTo(totalChance(6))
    expect(risk.worst).toEqual({ square: 6, rent: 270, chance: totalChance(6) })
  })
})

describe('distinctColors', () => {
  it('keeps character colours that are far apart', () => {
    expect(distinctColors(['#d7263d', '#3a86ff', '#15803d'])).toEqual(['#d7263d', '#3a86ff', '#15803d'])
  })

  it('swaps a colour that is close to an earlier player for a clear fallback', () => {
    // Ronaldo red and Wonder Woman red are easy to mix up.
    const out = distinctColors(['#d7263d', '#dc2626', null])
    expect(out[0]).toBe('#d7263d')
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) expect(colorDistance(out[i], out[j])).toBeGreaterThanOrEqual(150)
  })
})
