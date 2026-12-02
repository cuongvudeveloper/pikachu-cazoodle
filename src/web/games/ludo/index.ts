import { lazy } from 'react'
import type { WebGame } from '../types'
import { CharacterPreview } from './CharacterPreview'
import LudoMemberProgress from './MemberProgress'

export const ludoGame: WebGame = {
  Match: lazy(() => import('./Match')),
  MemberProgress: LudoMemberProgress,
  ChoicePreview: CharacterPreview,
  immersive: true,
}
