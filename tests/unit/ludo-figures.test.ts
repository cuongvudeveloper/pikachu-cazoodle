import { describe, expect, it } from 'vitest'
import { LUDO_CHARACTERS } from '../../src/shared/games/ludo/characters'
import { HorseFigure, figureFor, isKnownFigure } from '../../src/web/games/ludo/three/Figures'

describe('Ludo 3D figure dispatcher', () => {
  it('has a dedicated model for every selectable character', () => {
    for (const c of LUDO_CHARACTERS) {
      expect(isKnownFigure(c.id)).toBe(true)
      if (c.id === 'horse') expect(figureFor(c.id)).toBe(HorseFigure)
      else expect(figureFor(c.id)).not.toBe(HorseFigure)
    }
  })

  it('falls back to the horse for unknown, empty or missing ids', () => {
    expect(figureFor('does-not-exist')).toBe(HorseFigure)
    expect(figureFor('')).toBe(HorseFigure)
    expect(figureFor(null)).toBe(HorseFigure)
    expect(figureFor(undefined)).toBe(HorseFigure)
    expect(isKnownFigure('does-not-exist')).toBe(false)
  })
})
