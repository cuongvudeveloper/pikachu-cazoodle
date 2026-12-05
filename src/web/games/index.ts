import type { GameId } from '../../shared/games/types'
import { ludoGame } from './ludo'
import { olympiaGame } from './olympia'
import { pikachuGame } from './pikachu'
import { typhuGame } from './typhu'
import type { WebGame } from './types'

export type { ChoicePreviewProps, MatchProps, MemberProgressProps, SettingPreviewProps, SoloProps, WebGame } from './types'

/** Client side of every game. Keys must match the GameId union (the compiler enforces it). */
export const WEB_GAMES: Record<GameId, WebGame> = {
  pikachu: pikachuGame,
  ludo: ludoGame,
  olympia: olympiaGame,
  typhu: typhuGame,
}
