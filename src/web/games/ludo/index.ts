import { lazy } from 'react'
import type { WebGame } from '../types'
import { CharacterPreview } from './CharacterPreview'
import LudoMemberProgress from './MemberProgress'
import { ScenePreview } from './ScenePreview'

export const ludoGame: WebGame = {
  Match: lazy(() => import('./Match')),
  MemberProgress: LudoMemberProgress,
  ChoicePreview: CharacterPreview,
  settingPreviews: { scene: ScenePreview },
  immersive: true,
}
