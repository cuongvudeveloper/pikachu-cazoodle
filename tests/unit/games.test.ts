import { describe, expect, it } from 'vitest'
import { ALLOWED_DURATIONS } from '../../src/shared/games/types'
import type { GameId } from '../../src/shared/games/types'
import { GAMES, getGameMeta, isGameId, listGames, parseGameSettings } from '../../src/shared/games'
import { LUDO_CHARACTERS } from '../../src/shared/games/ludo/characters'
import { ludoMeta } from '../../src/shared/games/ludo/meta'
import { olympiaMeta } from '../../src/shared/games/olympia/meta'
import { pikachuMeta } from '../../src/shared/games/pikachu/meta'
import { typhuMeta } from '../../src/shared/games/typhu/meta'
import { defaultsFromFields } from '../../src/shared/games/settings'

describe('registry', () => {
  it('has exactly pikachu, ludo, olympia and typhu, keyed by their own id', () => {
    expect(Object.keys(GAMES).sort()).toEqual(['ludo', 'olympia', 'pikachu', 'typhu'])
    for (const id of Object.keys(GAMES) as GameId[]) expect(GAMES[id].id).toBe(id)
    expect(listGames().map((g) => g.id).sort()).toEqual(['ludo', 'olympia', 'pikachu', 'typhu'])
  })

  it('isGameId accepts only registered ids (not prototype keys)', () => {
    expect(isGameId('pikachu')).toBe(true)
    expect(isGameId('ludo')).toBe(true)
    expect(isGameId('olympia')).toBe(true)
    expect(isGameId('typhu')).toBe(true)
    for (const bad of ['chess', '', 'Pikachu', 'toString', '__proto__', 'constructor', null, undefined, 3, {}]) {
      expect(isGameId(bad)).toBe(false)
    }
  })

  it('getGameMeta returns undefined for unknown ids and never throws', () => {
    expect(getGameMeta('pikachu')).toBe(pikachuMeta)
    expect(getGameMeta('ludo')).toBe(ludoMeta)
    expect(getGameMeta('olympia')).toBe(olympiaMeta)
    expect(getGameMeta('typhu')).toBe(typhuMeta)
    expect(getGameMeta('nope')).toBeUndefined()
    expect(getGameMeta('__proto__')).toBeUndefined()
    expect(getGameMeta('hasOwnProperty')).toBeUndefined()
  })

  it('parseGameSettings validates per game and yields {} for unknown games', () => {
    expect(parseGameSettings('pikachu', { pointsPerLevel: 9999 })).toMatchObject({ pointsPerLevel: 2000, secPerPiece: 4 })
    expect(parseGameSettings('ludo', { dice: '2', exit: '1-6' })).toMatchObject({ dice: '2', exit: '1-6', home: 'exact' })
    expect(parseGameSettings('nope', { a: 1 })).toEqual({})
    expect(parseGameSettings('pikachu', null)).toEqual(defaultsFromFields(pikachuMeta.fields))
    expect(parseGameSettings('ludo', 'garbage')).toEqual(defaultsFromFields(ludoMeta.fields))
  })
})

describe('metadata', () => {
  it('pikachu: client authoritative, solo capable, total score ranking', () => {
    expect(pikachuMeta).toMatchObject({
      id: 'pikachu', name: 'Pikachu', minPlayers: 1, maxPlayers: 20, defaultDurationMinutes: 10,
      authority: 'client', hasSolo: true, rankingMetric: 'totalScore', accent: '#f5c518', icon: '⚡',
    })
    expect(pikachuMeta.memberChoice).toBeUndefined()
    expect(pikachuMeta.fields).toHaveLength(8)
  })

  it('ludo: server authoritative, 2 to 4 players, rating ranking, unique characters', () => {
    expect(ludoMeta).toMatchObject({
      id: 'ludo', name: 'Cờ cá ngựa', minPlayers: 2, maxPlayers: 4, defaultDurationMinutes: 30,
      authority: 'server', hasSolo: false, rankingMetric: 'rating', accent: '#e4572e', icon: '🐎',
    })
    expect(ludoMeta.memberChoice).toMatchObject({ unique: true })
    expect(ludoMeta.memberChoice?.options).toBe(LUDO_CHARACTERS)
    expect(ludoMeta.fields).toHaveLength(10)
  })

  it('olympia: server authoritative, 1 to 4 players, rating ranking, the Ludo characters and backdrops', () => {
    expect(olympiaMeta).toMatchObject({
      id: 'olympia', name: 'Đường lên đỉnh Olympia', minPlayers: 1, maxPlayers: 4, defaultDurationMinutes: 30,
      authority: 'server', hasSolo: false, rankingMetric: 'rating',
    })
    expect(olympiaMeta.memberChoice).toMatchObject({ unique: true })
    expect(olympiaMeta.memberChoice?.options).toBe(LUDO_CHARACTERS)
    const scene = olympiaMeta.fields.find((f) => f.key === 'scene')
    const ludoScene = ludoMeta.fields.find((f) => f.key === 'scene')
    expect(scene?.type === 'select' && ludoScene?.type === 'select' && scene.options).toEqual(ludoScene?.type === 'select' && ludoScene.options)
    expect(parseGameSettings('olympia', { answerSeconds: 999, buzzSeconds: 1, scene: 'tet' })).toEqual({ answerSeconds: 60, buzzSeconds: 3, scene: 'tet' })
  })

  it('typhu: server authoritative, 2 to 6 players, rating ranking, the Ludo characters and backdrops', () => {
    expect(typhuMeta).toMatchObject({
      id: 'typhu', name: 'Cờ tỷ phú', minPlayers: 2, maxPlayers: 6, defaultDurationMinutes: 30,
      authority: 'server', hasSolo: false, rankingMetric: 'rating',
    })
    expect(typhuMeta.memberChoice?.options).toBe(LUDO_CHARACTERS)
    expect(parseGameSettings('typhu', { turnSeconds: 999, scene: 'tet', freeParking: true })).toEqual({ auctions: true, freeParking: true, turnSeconds: 180, scene: 'tet' })
  })

  it('every game is well formed', () => {
    for (const g of listGames()) {
      expect(g.minPlayers).toBeGreaterThanOrEqual(1)
      expect(g.maxPlayers).toBeGreaterThanOrEqual(g.minPlayers)
      expect(g.maxPlayers).toBeLessThanOrEqual(20)
      expect((ALLOWED_DURATIONS as readonly number[]).includes(g.defaultDurationMinutes)).toBe(true)
      expect(g.accent).toMatch(/^#[0-9a-f]{6}$/i)
      for (const text of [g.name, g.tagline, g.description]) expect(text.trim().length).toBeGreaterThan(5)
      expect(g.rules.length).toBeGreaterThanOrEqual(5)
      for (const rule of g.rules) expect(rule.trim().length).toBeGreaterThan(10)
      const keys = g.fields.map((f) => f.key)
      expect(new Set(keys).size).toBe(keys.length)
      for (const f of g.fields) {
        expect(f.label.trim().length).toBeGreaterThan(0)
        if (f.type === 'number') {
          expect(f.default).toBeGreaterThanOrEqual(f.min)
          expect(f.default).toBeLessThanOrEqual(f.max)
        }
        if (f.type === 'select') expect(f.options.some((o) => o.value === f.default)).toBe(true)
      }
      // Defaults survive the parser unchanged.
      expect(parseGameSettings(g.id, defaultsFromFields(g.fields))).toEqual(defaultsFromFields(g.fields))
    }
  })
})

describe('Ludo characters', () => {
  it('keeps the 8 original ids and adds the 3D roster with distinct ids, badges and colours', () => {
    const ids = LUDO_CHARACTERS.map((c) => c.id)
    for (const id of ['ronaldo', 'messi', 'faker', 'neymar', 'mbappe', 'haaland', 'quanghai', 'son']) expect(ids).toContain(id)
    for (const id of ['naruto', 'sasuke', 'sakura', 'doraemon', 'nobita', 'xuka', 'trump', 'vuong', 'ironman', 'captain', 'thor', 'batman', 'superman', 'wonderwoman', 'jensen', 'kratos', 'spiderman', 'gdragon', 'taeyang', 'daesung', 'top', 'jennie', 'jisoo', 'horse'])
      expect(ids).toContain(id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z]+$/)
    for (const c of LUDO_CHARACTERS) expect(['ball', 'skill', 'rocket']).toContain(c.effect)
    const colors = LUDO_CHARACTERS.map((c) => c.color)
    for (const c of colors) expect(c).toMatch(/^#[0-9a-f]{6}$/i)
    expect(new Set(colors).size).toBe(colors.length)
    expect(new Set(LUDO_CHARACTERS.map((c) => c.badge)).size).toBe(ids.length)
  })

  it('uses only strong colours: no pastels, whites or greys', () => {
    const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
    for (const c of LUDO_CHARACTERS) {
      const v = parseInt((c.color ?? '').slice(1), 16)
      const [r, g, b] = [(v >> 16) & 255, (v >> 8) & 255, v & 255]
      const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
      const saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b, 1)
      expect(luminance, c.id).toBeLessThanOrEqual(0.4)
      expect(saturation, c.id).toBeGreaterThanOrEqual(0.3)
    }
  })
})
