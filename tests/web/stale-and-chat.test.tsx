import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ApiRequestError } from '../../src/web/lib/errors'
import { usePolling } from '../../src/web/lib/usePolling'
import { Countdown } from '../../src/web/ui'

const mocks = vi.hoisted(() => ({ chat: vi.fn(), postChat: vi.fn(), giphy: vi.fn() }))
vi.mock('../../src/web/lib/api', () => ({ api: mocks }))
vi.mock('../../src/web/lib/auth', () => ({ useAuth: () => ({ user: null }) }))

import { ChatPanel } from '../../src/web/pages/room/ChatPanel'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  mocks.chat.mockReset()
})

async function tick(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('usePolling stale results', () => {
  it('drops an in-flight poll that finishes after setData', async () => {
    let release: (n: number) => void = () => undefined
    let calls = 0
    const fn = vi.fn(
      () =>
        new Promise<number>((resolve) => {
          calls += 1
          if (calls === 1) resolve(1)
          else release = resolve
        }),
    )
    let set: (n: number) => void = () => undefined
    function Probe() {
      const p = usePolling(fn, 1000)
      set = p.setData
      return <p>{`data:${p.data ?? 'none'}`}</p>
    }
    render(<Probe />)
    await tick(0)
    expect(screen.getByText('data:1')).toBeTruthy()
    await tick(1000) // second poll is now in flight
    act(() => set(99)) // fresher action response
    expect(screen.getByText('data:99')).toBeTruthy()
    await act(async () => release(2)) // the older poll finally answers
    expect(screen.getByText('data:99')).toBeTruthy()
    await tick(1000) // polling continues afterwards
    expect(fn).toHaveBeenCalledTimes(3)
  })
})

describe('Countdown', () => {
  it('fires onDone once per endsAt, even when the callback identity changes', async () => {
    const onDone = vi.fn()
    const { rerender } = render(<Countdown endsAt={1000} now={() => 5000} onDone={() => onDone()} />)
    await tick(0)
    rerender(<Countdown endsAt={1000} now={() => 5000} onDone={() => onDone()} />)
    await tick(2000)
    expect(onDone).toHaveBeenCalledTimes(1)
    rerender(<Countdown endsAt={2000} now={() => 5000} onDone={() => onDone()} />)
    await tick(0)
    expect(onDone).toHaveBeenCalledTimes(2)
  })
})

describe('ChatPanel in a finished room', () => {
  it('shows the closed notice, stops polling and removes the input', async () => {
    mocks.chat.mockRejectedValue(new ApiRequestError('room_finished', 410))
    render(<ChatPanel roomId={3} canPost />)
    await tick(0)
    expect(screen.getByText('Phòng đã kết thúc nên trò chuyện đã đóng.')).toBeTruthy()
    expect(screen.queryByText(/Mất kết nối/)).toBeNull()
    expect(screen.queryByLabelText('Tin nhắn')).toBeNull()
    await tick(10_000)
    expect(mocks.chat).toHaveBeenCalledTimes(1)
  })
})

describe('ChatPanel close button', () => {
  it('renders only with onClose and calls it', async () => {
    mocks.chat.mockResolvedValue({ messages: [] })
    const onClose = vi.fn()
    const { rerender } = render(<ChatPanel roomId={5} canPost />)
    expect(screen.queryByRole('button', { name: 'Đóng trò chuyện' })).toBeNull()
    rerender(<ChatPanel roomId={5} canPost onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Đóng trò chuyện' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    await tick(0)
  })
})

describe('ChatPanel messages and pickers', () => {
  const user = { id: 9, username: 'u', displayName: 'U', avatarColor: '#112233', avatarUrl: null, createdAt: 0 }
  const msg = (id: number, text: string) => ({ id, user, text, createdAt: 1_700_000_000_000 })

  it('renders an allowed gif as an image and a spoofed one as plain text', async () => {
    mocks.chat.mockResolvedValue({
      messages: [
        msg(1, 'gif:https://media1.giphy.com/media/x/200.gif'),
        msg(2, 'gif:https://evil.example/x.gif'),
        msg(3, 'gif:https://media.giphy.com.evil.example/x.gif'),
      ],
    })
    const { container } = render(<ChatPanel roomId={4} canPost />)
    await tick(0)
    const imgs = container.querySelectorAll('img[alt="GIF"]')
    expect(imgs).toHaveLength(1)
    expect(imgs[0]!.getAttribute('src')).toBe('https://media1.giphy.com/media/x/200.gif')
    expect(screen.getByText('gif:https://evil.example/x.gif')).toBeTruthy()
    expect(screen.getByText('gif:https://media.giphy.com.evil.example/x.gif')).toBeTruthy()
  })

  it('inserts an emoji at the caret and keeps the pickers mutually exclusive', async () => {
    mocks.chat.mockResolvedValue({ messages: [] })
    mocks.giphy.mockResolvedValue({ gifs: [] })
    render(<ChatPanel roomId={5} canPost />)
    await tick(0)
    const input = screen.getByLabelText('Tin nhắn') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'helloworld' } })
    input.setSelectionRange(5, 5)

    fireEvent.click(screen.getByLabelText('Chọn biểu tượng cảm xúc'))
    expect(screen.getByRole('group', { name: 'Chọn biểu tượng cảm xúc' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '🔥' }))
    expect(input.value).toBe('hello🔥world')
    // panel stays open for multiple picks
    fireEvent.click(screen.getByRole('button', { name: '👍' }))
    expect(input.value.includes('👍')).toBe(true)

    fireEvent.click(screen.getByLabelText('Chọn GIF'))
    await tick(0)
    expect(screen.queryByRole('group', { name: 'Chọn biểu tượng cảm xúc' })).toBeNull()
    expect(screen.getByRole('group', { name: 'Chọn GIF' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Chọn GIF' })).toBeNull()
  })
})

describe('ChatPanel with the room poll newest id', () => {
  it('skips chat requests while nothing is newer and fetches at once when the id grows', async () => {
    const msg = (id: number) => ({ id, text: `m${id}`, createdAt: 0, user: { id: 9, username: 'u', displayName: 'U', avatarColor: '#000000', avatarUrl: null, createdAt: 0 } })
    mocks.chat.mockResolvedValueOnce({ messages: [msg(1), msg(2)] })
    const { rerender } = render(<ChatPanel roomId={6} canPost newestId={2} />)
    await tick(0)
    expect(mocks.chat).toHaveBeenCalledTimes(1)
    await tick(10_000) // several chat ticks, all skipped
    expect(mocks.chat).toHaveBeenCalledTimes(1)
    mocks.chat.mockResolvedValueOnce({ messages: [msg(3)] })
    rerender(<ChatPanel roomId={6} canPost newestId={3} />)
    await tick(0)
    expect(mocks.chat).toHaveBeenCalledTimes(2)
    expect(mocks.chat).toHaveBeenLastCalledWith(6, 2, expect.anything())
    expect(screen.getByText('m3')).toBeTruthy()
  })
})
