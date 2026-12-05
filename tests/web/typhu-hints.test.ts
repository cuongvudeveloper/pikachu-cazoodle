import { describe, expect, it } from 'vitest'
import { createTyphuState } from '../../src/shared/games/typhu/engine'
import { parseTyphuSettings } from '../../src/shared/games/typhu/settings'
import { rollRisk, setOf, totalChance } from '../../src/web/games/typhu/model'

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
