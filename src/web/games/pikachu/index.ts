import { lazy } from 'react'
import type { WebGame } from '../types'
import { PikachuMemberProgress } from './MemberProgress'

export const pikachuGame: WebGame = {
  Match: lazy(() => import('./Match')),
  Solo: lazy(() => import('./Solo')),
  MemberProgress: PikachuMemberProgress,
}
