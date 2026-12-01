import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { getGameMeta, listGames } from '../../shared/games/index'
import type { GameId, GameMeta } from '../../shared/games/types'

interface GamesContextValue {
  games: GameMeta[]
  /** Always false: the catalogue is the shared registry compiled into the bundle (same source as the Worker). */
  loading: boolean
  error: unknown
  retry: () => void
  get: (id: string) => GameMeta | undefined
}

const GamesContext = createContext<GamesContextValue | null>(null)

/** Shares the game catalogue (src/shared/games registry) with the whole app. */
export function GamesProvider({ children }: { children: ReactNode }) {
  const value = useMemo<GamesContextValue>(
    () => ({ games: listGames(), loading: false, error: null, retry: () => undefined, get: getGameMeta }),
    [],
  )
  return <GamesContext.Provider value={value}>{children}</GamesContext.Provider>
}

export function useGames(): GamesContextValue {
  const ctx = useContext(GamesContext)
  if (!ctx) throw new Error('useGames must be used inside <GamesProvider>')
  return ctx
}

/** Metadata of one game (undefined when the id is unknown). */
export function useGameMeta(id: GameId | string | undefined): GameMeta | undefined {
  const { get } = useGames()
  return id ? get(id) : undefined
}
