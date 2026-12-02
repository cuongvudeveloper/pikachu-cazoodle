import { lazy } from 'react'
import type { WebGame } from '../types'
import LudoMemberProgress from './MemberProgress'

export const ludoGame: WebGame = {
  Match: lazy(() => import('./Match')),
  MemberProgress: LudoMemberProgress,
  immersive: true,
}
