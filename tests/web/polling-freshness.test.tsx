import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import type { LudoState } from '../../src/shared/games/ludo/types'
import { useFreshestState } from '../../src/web/games/ludo/freshest'
import { usePolling } from '../../src/web/lib/usePolling'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

async function tick(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('usePolling setData', () => {
  it('resets the failure backoff so the next poll is back on the base interval', async () => {
    let calls = 0
    const fn = vi.fn(async () => {
      calls += 1
      if (calls === 2) throw new Error('boom')
      return calls
    })
    let set: (n: number) => void = () => undefined
    function Probe() {
      const p = usePolling(fn, 1000)
      set = p.setData
      return <p>{`data:${p.data ?? 'none'} failures:${p.failures}`}</p>
    }
    render(<Probe />)
    await tick(0)
    await tick(1000) // second call fails: next poll would wait 2000 ms
    expect(screen.getByText('data:1 failures:1')).toBeTruthy()
    act(() => set(9))
    expect(screen.getByText('data:9 failures:0')).toBeTruthy()
    await tick(1000)
    expect(fn).toHaveBeenCalledTimes(3)
  })
})

function ludo(over: Partial<LudoState>): LudoState {
  const seat = (username: string, eliminated: boolean) => ({ username, seat: 0, horses: [-1, -1, -1, -1], timeouts: 0, eliminated })
  return {
    version: 2, seats: [seat('a', false), seat('b', false)], turn: 0, phase: 'roll', dice: [], extraTurns: 0,
    deadline: null, winner: null, reason: null, log: [], moveCount: 5, ...over,
  }
}

describe('useFreshestState', () => {
  it('keeps the previous object when a poll brings identical content', () => {
    const first = ludo({})
    const { result, rerender } = renderHook(({ s }) => useFreshestState(s), { initialProps: { s: first } })
    rerender({ s: ludo({}) })
    expect(result.current).toBe(first)
    const changed = ludo({ turn: 1 })
    rerender({ s: changed })
    expect(result.current).toBe(changed)
  })

  it('keeps a snapshot with more eliminations over a later one with the same moveCount', () => {
    const fresh = ludo({ seats: ludo({}).seats.map((s, i) => ({ ...s, eliminated: i === 1 })) })
    const stale = ludo({})
    const { result, rerender } = renderHook(({ s }) => useFreshestState(s), { initialProps: { s: fresh } })
    rerender({ s: stale })
    expect(result.current?.seats[1]?.eliminated).toBe(true)
  })

  it('still accepts a newer moveCount', () => {
    const { result, rerender } = renderHook(({ s }) => useFreshestState(s), { initialProps: { s: ludo({}) } })
    rerender({ s: ludo({ moveCount: 6 }) })
    expect(result.current?.moveCount).toBe(6)
  })
})
