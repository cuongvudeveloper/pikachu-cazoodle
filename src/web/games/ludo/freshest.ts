// Guards against an older room snapshot arriving after a newer one (polling vs action response).
import { useState } from 'react'
import type { LudoState } from '../../../shared/games/ludo/types'

/** Monotonic progress of a game: more actions, then more eliminations, then game over. */
function progressOf(s: LudoState): [number, number, number] {
  return [s.moveCount, s.seats.filter((x) => x.eliminated).length, s.phase === 'over' ? 1 : 0]
}

function isAtLeastAsFresh(a: LudoState, b: LudoState): boolean {
  const pa = progressOf(a)
  const pb = progressOf(b)
  for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) return pa[i]! > pb[i]!
  return true
}

/** Same progress and same content: a poll that brought nothing new. */
function isSameSnapshot(a: LudoState, b: LudoState): boolean {
  return a.moveCount === b.moveCount && JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Returns the newest state seen so far; older snapshots (even with the same moveCount) are ignored.
 * A poll returning identical content keeps the previous object, so the board does not re-render.
 */
export function useFreshestState(incoming: LudoState | null): LudoState | null {
  const [latest, setLatest] = useState<LudoState | null>(incoming)
  if (incoming && incoming !== latest && (!latest || (isAtLeastAsFresh(incoming, latest) && !isSameSnapshot(incoming, latest)))) setLatest(incoming)
  return incoming ? latest : null
}
