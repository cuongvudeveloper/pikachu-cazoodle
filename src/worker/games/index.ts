import type { GameId } from '../../shared/games/types'
import { ludoServer } from './ludo'
import { olympiaServer } from './olympia'
import { pikachuServer } from './pikachu'
import { typhuServer } from './typhu'
import type { ServerGame } from './types'

/** Server side of every game; adding a game is one entry here (plus its GameMeta and web entry). */
export const SERVER_GAMES: Record<GameId, ServerGame> = {
  pikachu: pikachuServer,
  ludo: ludoServer,
  olympia: olympiaServer,
  typhu: typhuServer,
}

export function getServerGame(id: GameId): ServerGame {
  return SERVER_GAMES[id]
}
