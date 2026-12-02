// Entry point of the 3D Ludo view. Everything here is cheap to import: three.js only loads when
// `LazyBoard3D` is first rendered (wrap it in <Suspense>).
import { lazy } from 'react'
import { webglAvailable } from './ViewToggle'

const loadBoard3D = () => import('./Board3D')
export const LazyBoard3D = lazy(loadBoard3D)
/** Big turntable view of one character for the waiting-room picker (shares the three.js chunk). */
export const LazyCharacterPreview3D = lazy(() => import('./CharacterPreview3D'))
/** Live preview of a table backdrop for the settings forms (shares the three.js chunk). */
export const LazyScenePreview3D = lazy(() => import('./ScenePreview3D'))

/**
 * Fetches the 3D chunk when the browser is idle so switching to 3D is instant. Skipped on Data Saver
 * and on devices without WebGL. Safe to call repeatedly (the import is cached).
 */
export function prefetchBoard3D(): () => void {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (conn?.saveData || !webglAvailable()) return () => undefined
  const run = () => void loadBoard3D().catch(() => undefined)
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(run, { timeout: 5000 })
    return () => cancelIdleCallback(id)
  }
  const t = setTimeout(run, 2000)
  return () => clearTimeout(t)
}
export type { Board3DProps, LegalMove3D } from './Board3D'
export { ViewToggle, useLudoView, webglAvailable, type LudoView } from './ViewToggle'
