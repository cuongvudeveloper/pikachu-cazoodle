import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useStickToBottom } from '../../src/web/lib/useStickToBottom'

afterEach(cleanup)

function List({ ids, gif }: { ids: number[]; gif?: boolean }) {
  const list = useStickToBottom(ids.at(-1))
  return (
    <div ref={list.ref} onScroll={list.onScroll} role="log">
      {ids.map((id) => (
        <p key={id}>{`m${id}`}</p>
      ))}
      {gif && <img alt="GIF" src="data:," />}
    </div>
  )
}

/** jsdom has no layout: give the list a fixed geometry and a writable scrollTop. */
function fakeGeometry(el: HTMLElement, height: { scroll: number; client: number }) {
  let top = 0
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => height.scroll })
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => height.client })
  Object.defineProperty(el, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => (top = v) })
}

describe('useStickToBottom', () => {
  it('scrolls to the bottom when a new message arrives, even after the reader scrolled up', () => {
    const { rerender } = render(<List ids={[1]} />)
    const log = screen.getByRole('log')
    const h = { scroll: 1000, client: 200 }
    fakeGeometry(log, h)

    log.scrollTop = 100 // reader scrolls up into the history
    fireEvent.scroll(log)

    h.scroll = 1100
    rerender(<List ids={[1, 2]} />)
    expect(log.scrollTop).toBe(1100)
  })

  it('does not move the list when the messages did not change', () => {
    const { rerender } = render(<List ids={[1, 2]} />)
    const log = screen.getByRole('log')
    fakeGeometry(log, { scroll: 1000, client: 200 })
    log.scrollTop = 100
    fireEvent.scroll(log)
    rerender(<List ids={[1, 2]} />)
    expect(log.scrollTop).toBe(100)
  })

  it('keeps the bottom in view when a GIF finishes loading after the scroll', () => {
    const { rerender } = render(<List ids={[1]} />)
    const log = screen.getByRole('log')
    const h = { scroll: 500, client: 200 }
    fakeGeometry(log, h)
    rerender(<List ids={[1, 2]} gif />)
    expect(log.scrollTop).toBe(500)

    h.scroll = 800 // the image grew the list
    fireEvent.load(screen.getByAltText('GIF'))
    expect(log.scrollTop).toBe(800)
  })

  it('leaves the reader alone when an image loads while they read the history', () => {
    render(<List ids={[1]} gif />)
    const log = screen.getByRole('log')
    const h = { scroll: 1000, client: 200 }
    fakeGeometry(log, h)
    log.scrollTop = 100
    fireEvent.scroll(log)
    h.scroll = 1300
    fireEvent.load(screen.getByAltText('GIF'))
    expect(log.scrollTop).toBe(100)
  })
})
