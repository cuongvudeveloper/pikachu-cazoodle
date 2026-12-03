import { describe, expect, it } from 'vitest'
import { makeParseSettings as legacyMake } from '../legacy/settings-legacy'
import { defaultsFromFields, isDefaultSettings, makeParseSettings } from '../../src/shared/games/settings'
import type { SettingField } from '../../src/shared/games/types'
import { LUDO_FIELDS, parseLudoSettings } from '../../src/shared/games/ludo/settings'
import { DEFAULT_PIKACHU_SETTINGS, PIKACHU_FIELDS, parsePikachuSettings } from '../../src/shared/games/pikachu/settings'
import { rngOf } from './pikachu/helpers'

const FIELDS: ReadonlyArray<SettingField> = [
  { key: 'n', type: 'number', label: 'n', min: 10, max: 50, step: 5, default: 20 },
  { key: 'free', type: 'number', label: 'free', min: -3, max: 3, default: 1 },
  { key: 'flag', type: 'boolean', label: 'flag', default: true },
  { key: 'off', type: 'boolean', label: 'off', default: false },
  { key: 'mode', type: 'select', label: 'mode', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], default: 'b' },
]
const parse = makeParseSettings<Record<string, number | boolean | string>>(FIELDS)

describe('defaultsFromFields', () => {
  it('maps every key to its default', () => {
    expect(defaultsFromFields(FIELDS)).toEqual({ n: 20, free: 1, flag: true, off: false, mode: 'b' })
    expect(defaultsFromFields([])).toEqual({})
  })
})

describe('makeParseSettings', () => {
  it('returns the defaults for anything that is not a plain object', () => {
    const defaults = defaultsFromFields(FIELDS)
    for (const bad of [null, undefined, 5, 'x', true, [], [1, 2]]) expect(parse(bad)).toEqual(defaults)
    expect(parse({})).toEqual(defaults)
  })

  it('never throws, whatever the input', () => {
    const nasty: unknown[] = [Symbol('s'), { toString() { throw new Error('boom') } }, { valueOf() { throw new Error('boom') } }, 10n, new Date(0)]
    for (const v of nasty) {
      expect(() => parse({ n: v, free: v, flag: v, off: v, mode: v })).not.toThrow()
    }
    expect(parse({ n: { valueOf() { throw new Error('boom') } } }).n).toBe(20)
    expect(parse({ n: Symbol('s') }).n).toBe(20)
  })

  it('snaps numbers to the step and clamps to the range', () => {
    expect(parse({ n: 22 }).n).toBe(20)
    expect(parse({ n: 23 }).n).toBe(25)
    expect(parse({ n: 22.5 }).n).toBe(25)
    expect(parse({ n: 1000 }).n).toBe(50)
    expect(parse({ n: -1000 }).n).toBe(10)
    expect(parse({ n: 0 }).n).toBe(10)
    expect(parse({ n: '35' }).n).toBe(35)
    expect(parse({ n: ' 35 ' }).n).toBe(35)
    expect(parse({ n: true }).n).toBe(10) // Number(true) = 1, clamped
  })

  it('rounds to integers when a field has no step', () => {
    expect(parse({ free: 1.4 }).free).toBe(1)
    expect(parse({ free: 1.6 }).free).toBe(2)
    expect(parse({ free: -2.6 }).free).toBe(-3)
    expect(parse({ free: 99 }).free).toBe(3)
  })

  it('falls back to the default for non-numeric input', () => {
    for (const v of ['', '   ', 'abc', undefined, NaN, Infinity, -Infinity, {}, '1e999']) {
      expect(parse({ n: v }).n).toBe(20)
    }
    expect(parse({ n: null }).n).toBe(10) // Number(null) = 0, like the original
    expect(parse({ n: [] }).n).toBe(10) // Number([]) = 0, like the original
  })

  it('selects must match an option exactly', () => {
    expect(parse({ mode: 'a' }).mode).toBe('a')
    expect(parse({ mode: 'b' }).mode).toBe('b')
    for (const v of ['c', 'A', ' a', '', 1, null, undefined, ['a']]) expect(parse({ mode: v }).mode).toBe('b')
  })

  it('booleans: truthy spellings are true, any other present value is false, missing keeps the default', () => {
    for (const v of [true, 'on', '1', 'true']) {
      expect(parse({ flag: v, off: v })).toMatchObject({ flag: true, off: true })
    }
    for (const v of [false, 'off', '0', 'false', '', 0, 1, null, 'yes', 'TRUE']) {
      expect(parse({ flag: v, off: v })).toMatchObject({ flag: false, off: false })
    }
    // JSON semantics: a missing key is the default, not "unchecked".
    expect(parse({ n: 30 })).toMatchObject({ flag: true, off: false })
    expect(parse({ flag: undefined }).flag).toBe(true)
  })

  it('drops unknown keys and ignores inherited properties', () => {
    const out = parse({ n: 30, hack: 1, constructor: 'x' })
    expect(Object.keys(out).sort()).toEqual(['flag', 'free', 'mode', 'n', 'off'])
    expect(out.n).toBe(30)
    const inherited = Object.create({ n: 45 }) as Record<string, unknown>
    expect(parse(inherited).n).toBe(20)
  })

  it('is idempotent', () => {
    const once = parse({ n: 23, flag: 'on', mode: 'a', free: 2.2 })
    expect(parse(once)).toEqual(once)
  })

  it('does not read prefixed form keys any more (the SPA sends bare JSON keys)', () => {
    expect(parse({ game_n: 40 }).n).toBe(20)
  })
})

describe('compatibility with the original parser', () => {
  const legacyParse = legacyMake<Record<string, number | boolean | string>>(FIELDS, 'zzz_')
  it('agrees on numbers and selects, and on booleans whenever the key is present', () => {
    const rng = rngOf(5)
    const pool: unknown[] = [0, 1, 7, 12.5, 23, 49.9, 1e9, -1e9, '30', '', ' ', 'x', null, true, false, 'on', '1', 'true', 'a', 'b', 'c', NaN]
    for (let n = 0; n < 500; n++) {
      const pick = () => pool[Math.floor(rng() * pool.length)]
      const input = { n: pick(), free: pick(), flag: pick(), off: pick(), mode: pick() }
      expect(parse(input)).toEqual(legacyParse(input))
    }
  })

  it('differs from it only for MISSING booleans (default instead of false)', () => {
    expect(legacyParse({ n: 30 }).flag).toBe(false)
    expect(parse({ n: 30 }).flag).toBe(true)
  })
})

describe('isDefaultSettings', () => {
  it('is true only when every field equals its default', () => {
    expect(isDefaultSettings(FIELDS, defaultsFromFields(FIELDS))).toBe(true)
    expect(isDefaultSettings(FIELDS, { ...defaultsFromFields(FIELDS), n: 25 })).toBe(false)
    expect(isDefaultSettings(FIELDS, { ...defaultsFromFields(FIELDS), flag: false })).toBe(false)
    expect(isDefaultSettings(FIELDS, { ...defaultsFromFields(FIELDS), mode: 'a' })).toBe(false)
  })

  it('treats missing keys as defaults and ignores extra keys', () => {
    expect(isDefaultSettings(FIELDS, {})).toBe(true)
    expect(isDefaultSettings(FIELDS, { extra: 1 })).toBe(true)
    expect(isDefaultSettings([], { anything: 1 })).toBe(true)
  })
})

describe('Pikachu settings', () => {
  it('keeps the original fields, ranges, steps and defaults', () => {
    const table = PIKACHU_FIELDS.map((f) => (f.type === 'number' ? [f.key, f.min, f.max, f.step, f.default] : [f.key]))
    expect(table).toEqual([
      ['secPerPiece', 1, 10, 1, 4],
      ['pointsPerLevel', 100, 2000, 10, 720],
      ['timeBonusMax', 0, 2000, 2, 576],
      ['shufflePenalty', 0, 500, 10, 50],
      ['hintLimit', 0, 20, 1, 3],
      ['hintPenalty', 0, 500, 10, 0],
      ['shuffleLimit', 0, 30, 1, 10],
      ['shuffleBonusPerLevel', 0, 5, 1, 1],
    ])
    for (const f of PIKACHU_FIELDS) {
      expect(f.label.length).toBeGreaterThan(0)
      if (f.type === 'number') expect((f.default - f.min) % (f.step ?? 1)).toBe(0) // default reachable
    }
  })

  it('has the original defaults', () => {
    expect(DEFAULT_PIKACHU_SETTINGS).toEqual({
      secPerPiece: 4, pointsPerLevel: 720, timeBonusMax: 576, shufflePenalty: 50,
      hintLimit: 3, hintPenalty: 0, shuffleLimit: 10, shuffleBonusPerLevel: 1,
    })
    expect(parsePikachuSettings(null)).toEqual(DEFAULT_PIKACHU_SETTINGS)
    expect(Object.isFrozen(DEFAULT_PIKACHU_SETTINGS)).toBe(true)
  })

  it('snaps and clamps room values', () => {
    expect(parsePikachuSettings({ pointsPerLevel: 725, timeBonusMax: 577, secPerPiece: 99, hintLimit: -4, shuffleBonusPerLevel: 2.6 })).toEqual({
      ...DEFAULT_PIKACHU_SETTINGS, pointsPerLevel: 730, timeBonusMax: 578, secPerPiece: 10, hintLimit: 0, shuffleBonusPerLevel: 3,
    })
  })
})

describe('Ludo settings', () => {
  it('defaults are the standard rules of the reference game', () => {
    expect(parseLudoSettings(undefined)).toEqual({
      exit: '6', jump: false, home: 'exact', dice: '1', reverse: 'off', captureOnStart: true, allowPass: false, startWithHorse: false, turnSeconds: 45, scene: 'room',
    })
    expect(LUDO_FIELDS.map((f) => f.key)).toEqual(['exit', 'jump', 'home', 'dice', 'reverse', 'captureOnStart', 'allowPass', 'startWithHorse', 'turnSeconds', 'scene'])
  })

  it('validates values and drops removed (invented) keys', () => {
    const s = parseLudoSettings({
      exit: '1-6', jump: 'on', home: 'bogus', dice: '2', reverse: 'capture', captureOnStart: false, turnSeconds: 17,
      blockade: true, safeSquares: true, finishMode: 'first', horsesPerPlayer: 2,
    })
    expect(s).toEqual({ exit: '1-6', jump: true, home: 'exact', dice: '2', reverse: 'capture', captureOnStart: false, allowPass: false, startWithHorse: false, turnSeconds: 15, scene: 'room' })
    expect(parseLudoSettings({ dice: 2, exit: 6 })).toMatchObject({ dice: '1', exit: '6' })
    for (const scene of ['sea', 'cosmos', 'ubermensch', 'blackpink', 'space', 'snow', 'sakura', 'desert', 'prison', 'hospital', 'haunted', 'tet', 'noel', 'trungthu', 'quockhanh', 'hungvuong', 'phunu', 'nhagiao']) expect(parseLudoSettings({ scene }).scene).toBe(scene)
    expect(parseLudoSettings({ scene: 'volcano' }).scene).toBe('room')
  })
})
