import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { createSeededRandom } from '../../src/shared/games/pikachu/board'
import { generateBoard } from '../../src/shared/games/pikachu/engine'
import { ToastProvider } from '../../src/web/ui'
import { PikachuSoloGame } from '../../src/web/games/pikachu/Solo'
import { advance, findPair, stat, stubLayout, stubMedia, tapTile, tileEl } from './pikachu-helpers'

const SEED = 7

function mount() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <PikachuSoloGame me={null} rng={createSeededRandom(SEED)} />
      </ToastProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  stubLayout()
  stubMedia()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Pikachu solo', () => {
  it('renders a 16 x 9 board and a HUD that reflects the fresh game', async () => {
    const { container } = mount()
    await advance(100)
    expect(container.querySelectorAll('.pk-tile')).toHaveLength(144)
    expect(container.querySelectorAll('.pk-tile:not(.is-hidden)')).toHaveLength(144)
    expect(stat(container, 'level')).toBe('1')
    expect(stat(container, 'blood')).toBe('10')
    expect(stat(container, 'score')).toBe('0')
    expect(screen.getByRole('progressbar', { name: /Thời gian còn lại/ })).toBeTruthy()
  })

  it('removes a matching pair after the 200 ms animation and scores it', async () => {
    const { container } = mount()
    await advance(100)
    const mat = generateBoard(16, 9, createSeededRandom(SEED))
    const [[i1, j1], [i2, j2]] = findPair(mat, 16, 9)

    tapTile(container, i1, j1)
    expect(tileEl(container, i1, j1).classList.contains('is-sel')).toBe(true)
    tapTile(container, i2, j2)

    // Joined: tiles vanish and the path is drawn straight away, the score waits for the timer.
    expect(tileEl(container, i1, j1).classList.contains('is-hidden')).toBe(true)
    expect(tileEl(container, i2, j2).classList.contains('is-hidden')).toBe(true)
    expect(stat(container, 'score')).toBe('0')
    await advance(199)
    expect(stat(container, 'score')).toBe('0')
    await advance(1)
    expect(stat(container, 'score')).toBe('10')
    expect(container.querySelectorAll('.pk-tile:not(.is-hidden)')).toHaveLength(142)
  })

  it('highlights a hint for 1.2 s, spends a hint and updates the badge', async () => {
    const { container } = mount()
    await advance(100)
    const hint = screen.getByRole('button', { name: /^Gợi ý/ })
    expect(hint.querySelector('.pk-badge')?.textContent).toBe('3')

    fireEvent.click(hint)
    expect(container.querySelectorAll('.pk-tile.is-hint')).toHaveLength(2)
    expect(hint.querySelector('.pk-badge')?.textContent).toBe('2')
    await advance(1199)
    expect(container.querySelectorAll('.pk-tile.is-hint')).toHaveLength(2)
    await advance(1)
    expect(container.querySelectorAll('.pk-tile.is-hint')).toHaveLength(0)
  })

  it('shuffling costs a life and the penalty', async () => {
    const { container } = mount()
    await advance(100)
    fireEvent.click(screen.getByRole('button', { name: /^Đổi vị trí/ }))
    expect(stat(container, 'blood')).toBe('9')
    expect(stat(container, 'score')).toBe('-50')
  })

  it('selecting the same tile twice deselects; Esc clears the selection', async () => {
    const { container } = mount()
    await advance(100)
    tapTile(container, 3, 3)
    expect(tileEl(container, 3, 3).classList.contains('is-sel')).toBe(true)
    tapTile(container, 3, 3)
    expect(tileEl(container, 3, 3).classList.contains('is-sel')).toBe(false)
    tapTile(container, 4, 4)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(tileEl(container, 4, 4).classList.contains('is-sel')).toBe(false)
  })

  it('pauses the level clock while the replay dialog is open', async () => {
    const { container } = mount()
    await advance(100)
    const bar = () => container.querySelector<HTMLElement>('.pk-fill')?.style.getPropertyValue('--pct') ?? ''
    await advance(5000)
    const before = bar()
    expect(Number(before)).toBeLessThan(1)

    fireEvent.click(screen.getByRole('button', { name: /^Chơi lại/ }))
    expect(screen.getByRole('dialog', { name: 'Chơi lại?' })).toBeTruthy()
    await advance(4000)
    expect(bar()).toBe(before)

    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }))
    await advance(2000)
    expect(Number(bar())).toBeLessThan(Number(before))
  })
})
