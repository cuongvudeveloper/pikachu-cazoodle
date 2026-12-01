// Sprite preloading with a safety timeout so a stalled request never hides the board forever.
import { useEffect, useState } from 'react'

export const SPRITE_URL = '/games/pikachu/images/pieces-sprite.png'
const PRELOAD_TIMEOUT_MS = 8000

let spritePromise: Promise<void> | null = null

export function preloadSprite(): Promise<void> {
  spritePromise ??= new Promise<void>((resolve) => {
    const done = () => resolve()
    const img = new Image()
    img.onload = done
    img.onerror = done
    img.src = SPRITE_URL
    setTimeout(done, PRELOAD_TIMEOUT_MS)
  })
  return spritePromise
}

/** True once the tile sprite is cached by the browser. */
export function useSpriteReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    void preloadSprite().then(() => {
      if (!cancelled) setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])
  return ready
}
