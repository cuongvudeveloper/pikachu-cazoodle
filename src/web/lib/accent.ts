import type { CSSProperties } from 'react'

/** Inline style that exposes a game's accent colour as the --accent CSS variable. */
export function accentStyle(hex: string): CSSProperties {
  return { '--accent': hex } as CSSProperties
}
