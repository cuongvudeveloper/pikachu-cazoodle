// Entry point of the 3D Ludo view. Everything here is cheap to import: three.js only loads when
// `LazyBoard3D` is first rendered (wrap it in <Suspense>).
import { lazy } from 'react'

export const LazyBoard3D = lazy(() => import('./Board3D'))
export type { Board3DProps, LegalMove3D } from './Board3D'
export { ViewToggle, useLudoView, webglAvailable, type LudoView } from './ViewToggle'
