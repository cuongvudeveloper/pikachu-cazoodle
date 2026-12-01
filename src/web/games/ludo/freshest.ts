// Guards against an older room snapshot arriving after a newer one (polling vs action response).
import { useState } from 'react'
import type { LudoState } from '../../../shared/games/ludo/types'

/** Returns the newest state seen so far; snapshots with a lower moveCount are ignored. */
export function useFreshestState(incoming: LudoState | null): LudoState | null {
  const [latest, setLatest] = useState<LudoState | null>(incoming)
  if (incoming && incoming !== latest && (!latest || incoming.moveCount >= latest.moveCount)) setLatest(incoming)
  return incoming ? latest : null
}
