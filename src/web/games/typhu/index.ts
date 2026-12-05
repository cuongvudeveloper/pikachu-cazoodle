import { lazy } from 'react'
import { CharacterPreview } from '../ludo/CharacterPreview'
import { ScenePreview } from '../ludo/ScenePreview'
import type { WebGame } from '../types'
import TyphuMemberProgress from './MemberProgress'

// Tokens are the Ludo characters and the table backdrops the Ludo scenes, so their previews are reused.
export const typhuGame: WebGame = {
  Match: lazy(() => import('./Match')),
  MemberProgress: TyphuMemberProgress,
  ChoicePreview: CharacterPreview,
  settingPreviews: { scene: ScenePreview },
  immersive: true,
}
