import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { RoomResponse, RoomView } from '../../src/shared/api'
import { generateMatchBoards } from '../../src/shared/games/pikachu/board'
import { DEFAULT_PIKACHU_SETTINGS } from '../../src/shared/games/pikachu/settings'
import { ApiRequestError } from '../../src/web/lib/errors'
import { ToastProvider } from '../../src/web/ui'
import { member, room } from './fixtures'
import { advance, findPair, stat, stubLayout, stubMedia, tapTile, tileEl } from './pikachu-helpers'

const mocks = vi.hoisted(() => ({
  enter: vi.fn(),
  progress: vi.fn(),
  forfeit: vi.fn(),
  forfeitBeacon: vi.fn(),
}))
vi.mock('../../src/web/lib/api', () => ({ api: mocks }))

import PikachuMatch from '../../src/web/games/pikachu/Match'
import { resetEntries } from '../../src/web/games/pikachu/progressSync'
import { PikachuMemberProgress } from '../../src/web/games/pikachu/MemberProgress'

const BOARDS = generateMatchBoards(42)

function pikachuRoom(over: Partial<RoomView> = {}): RoomView {
  const now = Date.now()
  return room({
    gameId: 'pikachu',
    status: 'playing',
    startedAt: now,
    endsAt: now + 600_000,
    settings: { ...DEFAULT_PIKACHU_SETTINGS },
    members: [member(1, { state: 'playing' }), member(2, { state: 'playing' })],
    me: { role: 'player', state: 'playing', isOwner: true },
    ...over,
  })
}

function respond(r: RoomView): RoomResponse {
  return { room: r, serverNow: Date.now(), chatLastId: 0 }
}

function mount(r: RoomView, strict = false) {
  const onRoomUpdate = vi.fn()
  const refresh = vi.fn().mockResolvedValue(undefined)
  // useBlocker needs a data router.
  const router = createMemoryRouter(
    [
      {
        path: '/rooms/7',
        element: (
          <ToastProvider>
            <PikachuMatch room={r} serverNow={Date.now()} me={r.members[0].user} refresh={refresh} onRoomUpdate={onRoomUpdate} />
          </ToastProvider>
        ),
      },
      { path: '/lobby', element: <p>lobby page</p> },
    ],
    { initialEntries: ['/rooms/7'] },
  )
  const tree = <RouterProvider router={router} />
  const out = render(strict ? <StrictMode>{tree}</StrictMode> : tree)
  return { ...out, onRoomUpdate, refresh, router }
}

beforeEach(() => {
  vi.useFakeTimers()
  resetEntries()
  localStorage.clear()
  stubLayout()
  stubMedia()
  const r = pikachuRoom()
  mocks.enter.mockResolvedValue({
    boards: BOARDS,
    settings: { ...DEFAULT_PIKACHU_SETTINGS },
    startedAt: r.startedAt,
    endsAt: r.endsAt,
    serverNow: Date.now(),
  })
  mocks.progress.mockImplementation(() => Promise.resolve(respond(r)))
  mocks.forfeit.mockResolvedValue({ ok: true })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Object.values(mocks).forEach((m) => m.mockReset())
})

describe('Pikachu room match (contestant)', () => {
  it('calls enter exactly once even under StrictMode and plays the server boards', async () => {
    const { container } = mount(pikachuRoom(), true)
    await advance(100)
    expect(mocks.enter).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('.pk-tile:not(.is-hidden)')).toHaveLength(144)
    // The first board is the server's: tile (1,1) shows the same icon as in boards[0].
    const kind = BOARDS[0][1][1]
    expect(tileEl(container, 1, 1).style.backgroundPosition).toBe(`${-(kind - 1) * 40}px 0px`)
    expect(stat(container, 'blood')).toBe('10')
  })

  it('reports progress and a pair match through the API', async () => {
    const { container } = mount(pikachuRoom())
    await advance(100)
    expect(mocks.progress).toHaveBeenCalled()
    const first = mocks.progress.mock.calls[0]
    expect(first[0]).toBe(7)
    expect(first[1]).toMatchObject({ score: 0, level: 1, blood: 10, cols: 16, rows: 9, totalPieces: 144, remainPieces: 144 })

    const [[i1, j1], [i2, j2]] = findPair(BOARDS[0], 16, 9)
    tapTile(container, i1, j1)
    tapTile(container, i2, j2)
    await advance(200)
    expect(stat(container, 'score')).toBe('10')
    await advance(1600)
    const last = mocks.progress.mock.calls.at(-1)?.[1] as { score: number; remainPieces: number }
    expect(last.score).toBe(10)
    expect(last.remainPieces).toBe(142)
  })

  it('shows the room clock in the HUD', async () => {
    mount(pikachuRoom())
    await advance(100)
    expect(screen.getByRole('timer', { name: /Phòng còn/ })).toBeTruthy()
  })

  it('tells an eliminated entry what happened and lets the player go back to the room', async () => {
    mocks.enter.mockRejectedValue(new ApiRequestError('eliminated', 409))
    const { refresh } = mount(pikachuRoom())
    await advance(100)
    expect(screen.getByText('Bạn đã bị loại')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Về phòng' }))
    expect(refresh).toHaveBeenCalled()
  })

  it('forfeits through a beacon when the page is hidden mid-match', async () => {
    mount(pikachuRoom())
    await advance(100)
    window.dispatchEvent(new Event('pagehide'))
    expect(mocks.forfeitBeacon).toHaveBeenCalledWith(7)
  })
})

describe('Pikachu leaving the match page', () => {
  it('asks before in-app navigation, forfeits on confirm and then proceeds', async () => {
    const { router } = mount(pikachuRoom(), true)
    await advance(100)
    await act(async () => {
      await router.navigate('/lobby')
    })
    expect(router.state.location.pathname).toBe('/rooms/7')
    expect(screen.getByText('Rời trận là bạn sẽ bị loại. Bạn chắc chứ?')).toBeTruthy()
    expect(mocks.forfeit).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rời trận' }))
    })
    await advance(50)
    expect(mocks.forfeit).toHaveBeenCalledWith(7)
    expect(router.state.location.pathname).toBe('/lobby')
  })

  it('stays in the match when the player cancels, and never forfeits on a plain unmount', async () => {
    const { router, unmount } = mount(pikachuRoom())
    await advance(100)
    await act(async () => {
      await router.navigate('/lobby')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    await advance(50)
    expect(router.state.location.pathname).toBe('/rooms/7')
    expect(mocks.forfeit).not.toHaveBeenCalled()
    unmount()
    expect(mocks.forfeit).not.toHaveBeenCalled()
  })
})

describe('Pikachu spectating', () => {
  it('shows a mini board per contestant with their score', async () => {
    const mat = BOARDS[0]
    const progress = {
      score: 120, level: 2, blood: 9, timeLimit: 576, timeLeft: 400, totalPieces: 144, remainPieces: 100,
      cols: 16, rows: 9, mat, firstSel: null, lastPath: null, pathTs: 0, updatedAt: 1,
    }
    const r = pikachuRoom({
      me: { role: 'spectator', state: 'playing', isOwner: false },
      members: [member(1, { progress }), member(2, { progress: { ...progress, score: 300 } })],
    })
    const { container } = mount(r)
    await advance(100)
    expect(mocks.enter).not.toHaveBeenCalled()
    expect(screen.getAllByRole('button', { name: /Xem bàn cờ của/ })).toHaveLength(2)
    expect(container.querySelectorAll('.pk-card')).toHaveLength(2)
    // Highest score first.
    expect(container.querySelector('.pk-card')?.textContent).toContain('300')
    expect(container.querySelectorAll('.pk-tile:not(.is-hidden)').length).toBeGreaterThan(0)
  })
})

describe('PikachuMemberProgress', () => {
  it('shows score and level, and tolerates garbage', () => {
    const good = member(1, { progress: { score: 55, level: 3, totalPieces: 144, remainPieces: 72, cols: 16, rows: 9 } })
    const { rerender, container } = render(<PikachuMemberProgress member={good} room={pikachuRoom()} />)
    expect(container.textContent).toContain('55')
    expect(container.textContent).toContain('Bàn 3')
    rerender(<PikachuMemberProgress member={member(1, { progress: 'nope' })} room={pikachuRoom()} />)
    expect(container.textContent).toBe('-')
  })
})
