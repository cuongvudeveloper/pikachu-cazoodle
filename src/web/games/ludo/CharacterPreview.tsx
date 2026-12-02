// Waiting-room preview of a Ludo character: the 3D figure on a turntable, or a large badge when
// WebGL is unavailable or the 3D chunk fails to load. The canvas stays mounted while the shown
// character changes, so hovering through the list never creates a new WebGL context.
import { Component, Suspense, type ReactNode } from 'react'
import { LUDO_CHARACTERS } from '../../../shared/games/ludo/characters'
import { useMediaQuery } from '../../lib/useMediaQuery'
import type { ChoicePreviewProps } from '../types'
import { LazyCharacterPreview3D, webglAvailable } from './three'

export class PreviewBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function BadgeFallback({ id, color }: { id: string; color: string }) {
  const badge = LUDO_CHARACTERS.find((c) => c.id === id)?.badge ?? id.slice(0, 2).toUpperCase()
  return (
    <div className="grid h-full place-items-center">
      <span className="grid size-28 place-items-center rounded-full text-3xl font-bold text-ink-950 shadow-lg" style={{ backgroundColor: color }}>
        {badge}
      </span>
    </div>
  )
}

export function CharacterPreview({ id, color }: ChoicePreviewProps) {
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const fallback = <BadgeFallback id={id} color={color} />
  if (!webglAvailable()) return fallback
  return (
    <PreviewBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <LazyCharacterPreview3D id={id} color={color} reducedMotion={reduced} />
      </Suspense>
    </PreviewBoundary>
  )
}
