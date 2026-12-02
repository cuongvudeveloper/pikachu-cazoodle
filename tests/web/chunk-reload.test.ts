import { afterEach, describe, expect, it, vi } from 'vitest'
import { isChunkLoadError, reloadForNewBuild } from '../../src/web/lib/chunkReload'

describe('chunk reload after a deploy', () => {
  afterEach(() => {
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('recognises failed dynamic imports across browsers', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/Match-abc.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true)
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
  })

  it('reloads once, then stops within the guard window', () => {
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
    expect(reloadForNewBuild(1_000_000)).toBe(true)
    expect(reloadForNewBuild(1_030_000)).toBe(false)
    expect(reloadForNewBuild(1_070_000)).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })
})
