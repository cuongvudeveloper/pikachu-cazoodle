import { describe, expect, it } from 'vitest'
import { CARDS } from '../../../src/shared/games/typhu/cards'
import { applyTyphuAction, createTyphuState } from '../../../src/shared/games/typhu/engine'
import { parseTyphuSettings } from '../../../src/shared/games/typhu/settings'
import type { TyphuEvent, TyphuState } from '../../../src/shared/games/typhu/types'
import { calloutFor, JUMP_MS, pathMs, pathsFromEvents, stagesFor, STEP_MS, transitionMs, walkSquares } from '../../../src/web/games/typhu/motion'

const NOW = 1_000_000
const settings = parseTyphuSettings({})

/** rng returning values that make each die show `faces` in turn. */
function diceRng(...faces: number[]): () => number {
  let i = 0
  return () => (faces[i++ % faces.length] - 1) / 6 + 0.01
}

function rolled(faces: [number, number]): { before: TyphuState; after: TyphuState } {
  const before = createTyphuState(settings, ['an', 'binh'], NOW, () => 0)
  const res = applyTyphuAction(before, settings, before.players[before.turn].username, { type: 'roll' }, NOW, diceRng(...faces))
  if (!res.ok) throw new Error(res.error)
  return { before, after: res.state }
}

describe('walkSquares', () => {
  it('steps forwards one square at a time and wraps past Xuất phát', () => {
    expect(walkSquares(3, 7)).toEqual([4, 5, 6, 7])
    expect(walkSquares(38, 2)).toEqual([39, 0, 1, 2])
  })

  it('steps backwards for the "Lùi lại 3 ô" card', () => {
    expect(walkSquares(7, 4, true)).toEqual([6, 5, 4])
    expect(walkSquares(1, 38, true)).toEqual([0, 39, 38])
  })

  it('is empty when the token stays', () => {
    expect(walkSquares(5, 5)).toEqual([])
  })
})

describe('pathsFromEvents', () => {
  it('hops along moves and flies to jail', () => {
    const events: TyphuEvent[] = [
      { type: 'roll', user: 'an', dice: [1, 2] },
      { type: 'move', user: 'an', from: 27, to: 30 },
      { type: 'jail', user: 'an', reason: 'square' },
    ]
    expect(pathsFromEvents(events)).toEqual({
      an: [
        { square: 28, jump: false },
        { square: 29, jump: false },
        { square: 30, jump: false },
        { square: 10, jump: true },
      ],
    })
  })

  it('walks back only for the back card, and forwards round the board otherwise', () => {
    const back = CARDS.chance.findIndex((c) => c.effect.t === 'back')
    const toStation = CARDS.chance.findIndex((c) => c.effect.t === 'goto' && c.effect.square === 5)
    expect(
      pathsFromEvents([
        { type: 'card', user: 'an', deck: 'chance', card: back },
        { type: 'move', user: 'an', from: 7, to: 4 },
      ]).an.map((s) => s.square),
    ).toEqual([6, 5, 4])
    expect(
      pathsFromEvents([
        { type: 'card', user: 'an', deck: 'chance', card: toStation },
        { type: 'move', user: 'an', from: 7, to: 5 },
      ]).an,
    ).toHaveLength(38)
  })

  it('compresses long walks', () => {
    const short = pathsFromEvents([{ type: 'move', user: 'an', from: 0, to: 4 }]).an
    expect(pathMs(short)).toBe(4 * STEP_MS)
    const long = pathsFromEvents([{ type: 'move', user: 'an', from: 1, to: 0 }]).an
    expect(long).toHaveLength(39)
    expect(pathMs(long)).toBeLessThan(39 * STEP_MS)
    expect(pathMs([{ square: 10, jump: true }])).toBe(JUMP_MS)
  })
})

describe('playback stages', () => {
  it('splits a roll that moved a token into a dice stage and the move', () => {
    const { before, after } = rolled([2, 3])
    const stages = stagesFor(before, after)
    expect(stages).toHaveLength(2)
    const [dice, next] = stages
    expect(next).toBe(after)
    expect(dice.dice).toEqual([2, 3])
    expect(dice.players.map((p) => p.position)).toEqual(before.players.map((p) => p.position))
    expect(dice.moveCount).toBeGreaterThan(before.moveCount)
    expect(dice.moveCount).toBeLessThan(after.moveCount)
    expect(dice.log[dice.log.length - 1].type).toBe('roll')
  })

  it('times the dice stage and the walk', () => {
    const { before, after } = rolled([2, 3])
    const [dice, next] = stagesFor(before, after)
    expect(transitionMs(before, dice, { reduced: false, diceMs: 700 })).toBe(700)
    expect(transitionMs(dice, next, { reduced: false, diceMs: 700 })).toBeGreaterThanOrEqual(5 * STEP_MS)
    expect(transitionMs(before, after, { reduced: true, diceMs: 700 })).toBe(0)
  })

  it('leaves a transition without a roll whole', () => {
    const { after } = rolled([2, 3])
    expect(stagesFor(after, after)).toEqual([after])
  })
})

describe('calloutFor', () => {
  const nameOf = (u: string) => u.toUpperCase()

  it('announces rent with the amount', () => {
    const c = calloutFor([{ type: 'rent', user: 'an', owner: 'binh', square: 1, amount: 4 }], nameOf, 'binh')
    expect(c).toMatchObject({ tone: 'red', user: 'an' })
    expect(c?.detail).toContain('cho Bạn')
  })

  it('prefers jail over the move that led there', () => {
    const c = calloutFor(
      [
        { type: 'move', user: 'an', from: 27, to: 30 },
        { type: 'jail', user: 'an', reason: 'square' },
      ],
      nameOf,
      null,
    )
    expect(c?.title).toBe('Vào tù!')
  })

  it('stays quiet for a plain roll and move', () => {
    expect(
      calloutFor(
        [
          { type: 'roll', user: 'an', dice: [1, 2] },
          { type: 'move', user: 'an', from: 0, to: 3 },
        ],
        nameOf,
        null,
      ),
    ).toBeNull()
  })
})
