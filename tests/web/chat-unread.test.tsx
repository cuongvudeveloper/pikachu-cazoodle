import { describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach } from 'vitest'
import { INITIAL_CHAT_UNREAD, nextChatUnread, useChatUnread } from '../../src/web/lib/chatUnread'

afterEach(cleanup)

describe('nextChatUnread', () => {
  it('treats the first observation as a baseline', () => {
    expect(nextChatUnread(INITIAL_CHAT_UNREAD, 40, false)).toEqual({ seen: 40, unread: 0 })
  })
  it('counts advances while hidden and ignores unchanged ids', () => {
    let s = nextChatUnread(INITIAL_CHAT_UNREAD, 40, false)
    s = nextChatUnread(s, 40, false)
    expect(s.unread).toBe(0)
    s = nextChatUnread(s, 41, false)
    s = nextChatUnread(s, 45, false)
    expect(s).toEqual({ seen: 45, unread: 2 })
  })
  it('re-baselines after a 0 (non-member) observation so joining shows no phantom badge', () => {
    let s = nextChatUnread(INITIAL_CHAT_UNREAD, 0, false)
    s = nextChatUnread(s, 57, false)
    expect(s).toEqual({ seen: 57, unread: 0 })
  })
  it('clears while open', () => {
    const s = nextChatUnread({ seen: 45, unread: 2 }, 46, true)
    expect(s).toEqual({ seen: 46, unread: 0 })
  })
})

describe('useChatUnread', () => {
  function Probe({ id, open }: { id: number | undefined; open: boolean }) {
    return <p>{`unread:${useChatUnread(id, open)}`}</p>
  }
  it('shows a count while hidden and clears when opened', () => {
    const { rerender } = render(<Probe id={10} open={false} />)
    expect(screen.getByText('unread:0')).toBeTruthy()
    rerender(<Probe id={11} open={false} />)
    expect(screen.getByText('unread:1')).toBeTruthy()
    rerender(<Probe id={12} open={false} />)
    expect(screen.getByText('unread:2')).toBeTruthy()
    act(() => rerender(<Probe id={12} open />))
    expect(screen.getByText('unread:0')).toBeTruthy()
    rerender(<Probe id={12} open={false} />)
    expect(screen.getByText('unread:0')).toBeTruthy()
  })
})
