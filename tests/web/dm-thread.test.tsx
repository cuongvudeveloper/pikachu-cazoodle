import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ dmThread: vi.fn(), dmRead: vi.fn(), dmSend: vi.fn() }))
vi.mock('../../src/web/lib/api', () => ({ api: mocks }))

import { DmThread } from '../../src/web/components/social/DmThread'

const peer = { id: 2, username: 'p', displayName: 'Peer', avatarColor: '#ffffff', avatarUrl: null, createdAt: 0 }
const msg = (id: number, fromId: number) => ({ id, fromId, text: `m${id}`, createdAt: 0 })

beforeEach(() => {
  vi.useFakeTimers()
  mocks.dmRead.mockResolvedValue({ ok: true })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Object.values(mocks).forEach((m) => m.mockReset())
})
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

describe('DmThread', () => {
  it('marks an empty thread read once, not on every poll', async () => {
    mocks.dmThread.mockResolvedValue({ peer, messages: [] })
    render(<DmThread peer={peer} />)
    await tick(0)
    await tick(10_000)
    expect(mocks.dmThread.mock.calls.length).toBeGreaterThan(2)
    expect(mocks.dmRead).toHaveBeenCalledTimes(1)
  })

  it('does not skip a peer message that landed before our own send response', async () => {
    mocks.dmThread.mockResolvedValueOnce({ peer, messages: [] })
    render(<DmThread peer={peer} />)
    await tick(0)
    mocks.dmSend.mockResolvedValue({ message: msg(11, 1) })
    mocks.dmThread.mockResolvedValue({ peer, messages: [msg(10, 2), msg(11, 1)] })
    fireEvent.change(screen.getByLabelText(/Tin nhắn cho/), { target: { value: 'hi' } })
    await act(async () => void fireEvent.submit(screen.getByLabelText(/Tin nhắn cho/).closest('form')!))
    await tick(2600)
    expect(mocks.dmThread).toHaveBeenLastCalledWith(2, undefined, expect.anything()) // cursor still 0
    expect(screen.getByText('m10')).toBeTruthy()
  })

  it('does not mark read while the tab is hidden', async () => {
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    mocks.dmThread.mockResolvedValue({ peer, messages: [msg(5, 2)] })
    render(<DmThread peer={peer} />)
    await tick(0)
    expect(mocks.dmRead).not.toHaveBeenCalled()
    vis.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await tick(0)
    expect(mocks.dmRead).toHaveBeenCalledTimes(1)
    vis.mockRestore()
  })
})
