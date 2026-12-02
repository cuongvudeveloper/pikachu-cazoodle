import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiRequestError } from '../../src/web/lib/errors'
import { ToastProvider } from '../../src/web/ui'
import { ludoLikeMeta, member, room } from './fixtures'

const mocks = vi.hoisted(() => ({ forfeit: vi.fn(), leave: vi.fn(), sync: vi.fn(), room: vi.fn() }))
vi.mock('../../src/web/lib/api', () => ({ api: mocks }))
vi.mock('../../src/web/lib/auth', () => ({
  useAuth: () => ({ user: { id: 1, username: 'user1', displayName: 'user1' }, loading: false }),
}))
vi.mock('../../src/web/lib/games', () => ({ useGames: () => ({ get: () => ludoLikeMeta }) }))
vi.mock('../../src/web/games', () => ({ WEB_GAMES: { ludo: { Match: () => <p>match</p>, immersive: false } } }))
vi.mock('../../src/web/pages/room/ChatPanel', () => ({ ChatPanel: () => null }))
vi.mock('../../src/web/components/useRoomActions', () => ({ useRoomActions: () => ({ join: vi.fn(), dialog: null, busyId: null }) }))

import { PlayingView } from '../../src/web/pages/room/PlayingView'
import { Component as RoomPage } from '../../src/web/pages/room/RoomPage'

afterEach(() => {
  cleanup()
  Object.values(mocks).forEach((m) => m.mockReset())
})

const playing = room({ status: 'playing', startedAt: 0, endsAt: null, members: [member(1, { state: 'playing' }), member(2, { state: 'playing' })], me: { role: 'player', state: 'playing', isOwner: true } })

describe('leaving a running match', () => {
  it('forfeiting from the match view sends the contestant to the lobby', async () => {
    mocks.forfeit.mockResolvedValue({ ok: true })
    render(
      <MemoryRouter initialEntries={['/rooms/7']}>
        <ToastProvider>
          <Routes>
            <Route path="/rooms/7" element={<PlayingView room={playing} meta={ludoLikeMeta} serverNow={0} me={null} refresh={() => new Promise<void>(() => undefined)} onRoomUpdate={() => undefined} />} />
            <Route path="/lobby" element={<p>lobby page</p>} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Bỏ cuộc/ }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Bỏ cuộc' }).at(-1)!)
    await waitFor(() => expect(screen.getByText('lobby page')).toBeTruthy())
    expect(mocks.forfeit).toHaveBeenCalledTimes(1)
  })
})

describe('a spectator leaving a running match', () => {
  it('goes straight to the lobby even if the room refresh never answers', async () => {
    mocks.leave.mockResolvedValue({ ok: true })
    const spectating = room({ ...playing, me: { role: 'spectator', state: 'ready', isOwner: false } })
    render(
      <MemoryRouter initialEntries={['/rooms/7']}>
        <ToastProvider>
          <Routes>
            <Route path="/rooms/7" element={<PlayingView room={spectating} meta={ludoLikeMeta} serverNow={0} me={null} refresh={() => new Promise<void>(() => undefined)} onRoomUpdate={() => undefined} />} />
            <Route path="/lobby" element={<p>lobby page</p>} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Rời phòng/ }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Rời phòng' }).at(-1)!)
    await waitFor(() => expect(screen.getByText('lobby page')).toBeTruthy())
    expect(mocks.leave).toHaveBeenCalledTimes(1)
  })
})

describe('RoomPage', () => {
  it('shows "room gone" when a member poll finds the room deleted, instead of a stale room', async () => {
    const waiting = room({ me: { role: 'player', state: 'ready', isOwner: true } })
    mocks.room.mockResolvedValue({ room: waiting, serverNow: 0 })
    mocks.sync.mockRejectedValue(new ApiRequestError('not_found', 404))
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render(
        <MemoryRouter initialEntries={['/rooms/7']}>
          <ToastProvider>
            <Routes>
              <Route path="/rooms/:id" element={<RoomPage />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>,
      )
      await screen.findByText('Phòng thử')
      await vi.advanceTimersByTimeAsync(3500)
      await waitFor(() => expect(screen.getByText('Phòng không tồn tại')).toBeTruthy())
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('pollInterval for a finished room without a match', () => {
  it('backs off and then stops instead of polling every 3s forever', async () => {
    const { pollInterval } = await import('../../src/web/pages/room/RoomPage')
    expect(pollInterval('finished', 2_000)).toBe(3000)
    expect(pollInterval('finished', 30_000)).toBeGreaterThan(3000)
    expect(pollInterval('finished', 120_000)).toBeNull()
    expect(pollInterval('finished', null)).toBeNull()
    expect(pollInterval('playing', null)).toBe(2000)
  })
})
