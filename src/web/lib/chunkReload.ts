// After a deploy the hashed chunk files of the previous build are gone, so a tab opened before
// the deploy fails when it lazily imports a route or game chunk. Reloading fetches the new
// index.html and its new chunk names. A sessionStorage stamp keeps this to one reload per minute
// so a chunk that is really broken shows the error screen instead of reloading forever.

const KEY = 'chunk-reload-at'
const WINDOW_MS = 60_000

/** True when the error is a failed dynamic import / module preload (browser wording varies). */
export function isChunkLoadError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS|Failed to load module script/i.test(
    message,
  )
}

/** Reload once to pick up the new build; returns false when a reload was already tried recently. */
export function reloadForNewBuild(now: number = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (now - last < WINDOW_MS) return false
    sessionStorage.setItem(KEY, String(now))
  } catch {
    // Storage unavailable: still reload once; the next failure in this page shows the error.
  }
  window.location.reload()
  return true
}
