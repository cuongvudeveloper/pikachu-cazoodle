import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { nextDelay, usePolling } from '../../src/web/lib/usePolling'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('nextDelay', () => {
  it('doubles per failure and caps', () => {
    expect(nextDelay(2000, 0)).toBe(2000)
    expect(nextDelay(2000, 1)).toBe(4000)
    expect(nextDelay(2000, 3)).toBe(16000)
    expect(nextDelay(2000, 10, 30_000)).toBe(30_000)
  })
})

function Probe({ fn, interval }: { fn: () => Promise<number>; interval: number }) {
  const { data, failures } = usePolling(fn, interval)
  return <p>{`data:${data ?? 'none'} failures:${failures}`}</p>
}

async function tick(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('usePolling', () => {
  it('polls at the interval and keeps the latest data', async () => {
    let n = 0
    const fn = vi.fn(async () => ++n)
    render(<Probe fn={fn} interval={1000} />)
    await tick(0)
    expect(screen.getByText('data:1 failures:0')).toBeTruthy()
    await tick(1000)
    expect(screen.getByText('data:2 failures:0')).toBeTruthy()
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('backs off exponentially after failures, keeps old data and recovers', async () => {
    let call = 0
    const fn = vi.fn(async () => {
      call += 1
      if (call === 2 || call === 3) throw new Error('down')
      return call
    })
    render(<Probe fn={fn} interval={1000} />)
    await tick(0)
    expect(fn).toHaveBeenCalledTimes(1)

    await tick(1000) // call 2 fails -> next in 2000 ms
    expect(fn).toHaveBeenCalledTimes(2)
    expect(screen.getByText('data:1 failures:1')).toBeTruthy()

    await tick(1500)
    expect(fn).toHaveBeenCalledTimes(2) // still waiting (backoff)
    await tick(500) // call 3 fails -> next in 4000 ms
    expect(fn).toHaveBeenCalledTimes(3)
    expect(screen.getByText('data:1 failures:2')).toBeTruthy()

    await tick(3999)
    expect(fn).toHaveBeenCalledTimes(3)
    await tick(1) // call 4 succeeds
    expect(fn).toHaveBeenCalledTimes(4)
    expect(screen.getByText('data:4 failures:0')).toBeTruthy()

    await tick(1000) // back to the base interval
    expect(fn).toHaveBeenCalledTimes(5)
  })

  it('pauses while the tab is hidden and resumes immediately when visible', async () => {
    const fn = vi.fn(async () => 1)
    render(<Probe fn={fn} interval={1000} />)
    await tick(0)
    expect(fn).toHaveBeenCalledTimes(1)

    const setVisibility = (v: 'hidden' | 'visible') => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    setVisibility('hidden')
    await tick(5000)
    expect(fn).toHaveBeenCalledTimes(1)

    setVisibility('visible')
    await tick(0)
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
