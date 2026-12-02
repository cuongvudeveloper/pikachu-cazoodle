import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbortError } from './errors'

export interface PollingOptions {
  /** Changing the key discards old data and refetches immediately. */
  key?: string
  enabled?: boolean
  /** Stop polling while the tab is hidden (default true). Resumes with an immediate fetch. */
  pauseWhenHidden?: boolean
  /** Poll at this slower interval while hidden instead of pausing (e.g. keep a heartbeat alive). */
  hiddenIntervalMs?: number
  /** Cap for the exponential backoff applied after failures. */
  maxBackoffMs?: number
}

export interface PollingResult<T> {
  data: T | undefined
  error: unknown
  /** True until the first result (data or error) for the current key. */
  loading: boolean
  /** Consecutive failures since the last success. */
  failures: number
  /** Fetch now (resets the timer). */
  refresh: () => Promise<void>
  /** Replace the data without fetching (e.g. with an action response). */
  setData: (data: T) => void
}

/** Delay before the next poll: doubles per consecutive failure, capped. */
export function nextDelay(baseMs: number, failures: number, maxMs = 30_000): number {
  if (failures <= 0) return baseMs
  return Math.min(maxMs, baseMs * 2 ** failures)
}

/** Cheap deep equality for JSON payloads (poll responses are plain JSON). */
function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

interface State<T> {
  key: string
  data: T | undefined
  error: unknown
  settled: boolean
  failures: number
}

/**
 * Poll an async function. `intervalMs === null` fetches once (a plain query). Failures keep the
 * previous data, expose `error`, and back off exponentially.
 */
export function usePolling<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  intervalMs: number | null,
  opts: PollingOptions = {},
): PollingResult<T> {
  const { key = '', enabled = true, pauseWhenHidden = true, hiddenIntervalMs, maxBackoffMs = 30_000 } = opts
  const fnRef = useRef(fn)
  const keyRef = useRef(key)
  const runRef = useRef<() => Promise<void>>(() => Promise.resolve())
  /** Aborts the in-flight poll so a stale result can never overwrite fresher `setData` data. */
  const invalidateRef = useRef<() => void>(() => undefined)
  const [state, setState] = useState<State<T>>({ key, data: undefined, error: null, settled: false, failures: 0 })

  useEffect(() => {
    fnRef.current = fn
    keyRef.current = key
  })

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let ctrl: AbortController | null = null
    let failures = 0

    const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

    const schedule = () => {
      if (cancelled || intervalMs === null) return
      let base = intervalMs
      if (hidden()) {
        if (hiddenIntervalMs !== undefined) base = hiddenIntervalMs
        else if (pauseWhenHidden) return
      }
      clearTimeout(timer)
      timer = setTimeout(() => void run(), nextDelay(base, failures, maxBackoffMs))
    }

    const run = async (): Promise<void> => {
      clearTimeout(timer)
      ctrl?.abort()
      const mine = new AbortController()
      ctrl = mine
      try {
        const data = await fnRef.current(mine.signal)
        if (cancelled) return
        if (mine.signal.aborted) {
          // Invalidated by setData: drop the stale result but keep the poll loop alive.
          if (ctrl === mine) schedule()
          return
        }
        failures = 0
        // An identical payload keeps the previous state object, so React skips the re-render.
        setState((s) =>
          s.key === key && s.settled && s.error === null && s.failures === 0 && sameData(s.data, data)
            ? s
            : { key, data, error: null, settled: true, failures: 0 },
        )
      } catch (err) {
        if (cancelled) return
        if (mine.signal.aborted || isAbortError(err)) {
          if (ctrl === mine) schedule()
          return
        }
        failures += 1
        const n = failures
        setState((s) => ({ key, data: s.key === key ? s.data : undefined, error: err, settled: true, failures: n }))
      }
      schedule()
    }

    const onVisibility = () => {
      if (hidden()) {
        clearTimeout(timer)
        schedule()
      } else {
        void run()
      }
    }

    runRef.current = run
    // Fresh data from elsewhere ends the failure streak: back to the base cadence from now on.
    invalidateRef.current = () => {
      failures = 0
      ctrl?.abort()
      schedule()
    }
    void run()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      clearTimeout(timer)
      ctrl?.abort()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [key, enabled, intervalMs, pauseWhenHidden, hiddenIntervalMs, maxBackoffMs])

  const refresh = useCallback(() => runRef.current(), [])
  const setData = useCallback((data: T) => {
    invalidateRef.current()
    setState({ key: keyRef.current, data, error: null, settled: true, failures: 0 })
  }, [])

  const current = state.key === key
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : null,
    loading: enabled && !(current && state.settled),
    failures: current ? state.failures : 0,
    refresh,
    setData,
  }
}

/** A one-shot query: fetches on mount and whenever `key` changes. */
export function useQuery<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  key: string,
  opts: Omit<PollingOptions, 'key'> = {},
): PollingResult<T> {
  return usePolling(fn, null, { ...opts, key })
}
