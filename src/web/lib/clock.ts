import { useCallback, useEffect, useRef } from 'react'

/** Offset (ms) to add to the local clock to obtain server time. */
export function computeOffset(serverNow: number, localNow: number = Date.now()): number {
  return serverNow - localNow
}

/**
 * Returns a stable `now()` that yields estimated server time. Pass the `serverNow` of the latest
 * API response; the offset is re-sampled whenever it changes.
 */
export function useServerClock(serverNow: number | undefined): () => number {
  const offset = useRef(0)
  useEffect(() => {
    if (serverNow !== undefined) offset.current = computeOffset(serverNow)
  }, [serverNow])
  return useCallback(() => Date.now() + offset.current, [])
}
