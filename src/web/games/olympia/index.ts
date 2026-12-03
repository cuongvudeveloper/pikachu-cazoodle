import { lazy } from 'react'
import { CharacterPreview } from '../ludo/CharacterPreview'
import { ScenePreview } from '../ludo/ScenePreview'
import type { WebGame } from '../types'
import OlympiaMemberProgress from './MemberProgress'

// The characters and stage backdrops are the Ludo ones, so their waiting-room previews are reused.
export const olympiaGame: WebGame = {
  Match: lazy(() => import('./Match')),
  MemberProgress: OlympiaMemberProgress,
  ChoicePreview: CharacterPreview,
  settingPreviews: { scene: ScenePreview },
  immersive: true,
}
