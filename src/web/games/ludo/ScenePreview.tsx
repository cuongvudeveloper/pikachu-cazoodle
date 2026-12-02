// Settings-form preview of the Ludo table backdrop (`scene`): the live 3D scene, or the match page
// gradient with the theme name when WebGL is unavailable or the 3D chunk fails to load.
import { Suspense } from 'react'
import { useMediaQuery } from '../../lib/useMediaQuery'
import type { SettingPreviewProps } from '../types'
import { PreviewBoundary } from './CharacterPreview'
import { SCENE_PAGE_BG, sceneTheme } from './scenes'
import { LazyScenePreview3D, webglAvailable } from './three'

export function ScenePreview({ value, label }: SettingPreviewProps) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const theme = sceneTheme(value)
  const fallback = (
    <div className="grid h-full place-items-center text-sm font-semibold text-paper-50" style={{ background: SCENE_PAGE_BG[theme] }}>
      {label}
    </div>
  )
  return (
    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg border border-ink-600" style={{ background: SCENE_PAGE_BG[theme] }} aria-label={`Xem trước phông nền: ${label}`} role="img">
      {webglAvailable() ? (
        <PreviewBoundary fallback={fallback}>
          <Suspense fallback={fallback}>
            <LazyScenePreview3D theme={theme} reducedMotion={reduced} />
          </Suspense>
        </PreviewBoundary>
      ) : (
        fallback
      )}
      <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-ink-950/70 px-2 py-0.5 text-xs text-paper-50">{label}</span>
    </div>
  )
}
