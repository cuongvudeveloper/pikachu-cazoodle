// Registry of game metadata. Adding a game: extend GameId in ./types, add its meta here.
import type { GameId, GameMeta, GameSettings } from './types'
import { ludoMeta } from './ludo/meta'
import { parseLudoSettings } from './ludo/settings'
import { olympiaMeta } from './olympia/meta'
import { parseOlympiaSettings } from './olympia/settings'
import { typhuMeta } from './typhu/meta'
import { parseTyphuSettings } from './typhu/settings'
import { pikachuMeta } from './pikachu/meta'
import { parsePikachuSettings } from './pikachu/settings'

export const GAMES: Record<GameId, GameMeta> = {
  pikachu: pikachuMeta,
  ludo: ludoMeta,
  olympia: olympiaMeta,
  typhu: typhuMeta,
}

const PARSERS: Record<GameId, (input: unknown) => GameSettings> = {
  pikachu: parsePikachuSettings,
  ludo: parseLudoSettings,
  olympia: parseOlympiaSettings,
  typhu: parseTyphuSettings,
}

export function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(GAMES, value)
}

/** Metadata of a game; undefined for an unknown id (never throws). */
export function getGameMeta(id: string): GameMeta | undefined {
  return isGameId(id) ? GAMES[id] : undefined
}

export function listGames(): GameMeta[] {
  return Object.values(GAMES)
}

/** Validates settings for a game with its total parser; unknown ids yield an empty object. */
export function parseGameSettings(id: string, input: unknown): GameSettings {
  return isGameId(id) ? PARSERS[id](input) : {}
}
