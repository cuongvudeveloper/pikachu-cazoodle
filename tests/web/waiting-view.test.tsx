import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../src/web/ui'
import { WaitingView } from '../../src/web/pages/room/WaitingView'
import { getRoomPermissions } from '../../src/web/lib/room'
import type { RoomView } from '../../src/shared/api'
import { ludoLikeMeta, member, room } from './fixtures'

afterEach(cleanup)

function mount(r: RoomView, myUserId: number | null) {
  const onJoin = vi.fn()
  render(
    <MemoryRouter>
      <ToastProvider>
        <WaitingView room={r} meta={ludoLikeMeta} myUserId={myUserId} onUpdate={() => undefined} onJoin={onJoin} />
      </ToastProvider>
    </MemoryRouter>,
  )
  return { onJoin }
}

describe('getRoomPermissions', () => {
  it('lets the owner start only with enough players', () => {
    const alone = room({ members: [member(1)] })
    const p = getRoomPermissions(alone, ludoLikeMeta, 1)
    expect(p.isOwner).toBe(true)
    expect(p.canStart).toBe(false)
    expect(p.startHint).toMatch(/ít nhất 2 người chơi/)
    expect(getRoomPermissions(room({ members: [member(1), member(2, { ready: true })] }), ludoLikeMeta, 1).canStart).toBe(true)
  })

  it('waits for every other contestant to be ready (the owner and spectators need not)', () => {
    const r = room({ members: [member(1), member(2), member(3, { role: 'spectator' })] })
    const p = getRoomPermissions(r, ludoLikeMeta, 1)
    expect(p.canStart).toBe(false)
    expect(p.notReadyCount).toBe(1)
    expect(p.startHint).toMatch(/1 người chơi chưa sẵn sàng/)
  })

  it('does not let non-owners start, edit or kick', () => {
    const r = room({ me: { role: 'player', state: 'ready', isOwner: false } })
    const p = getRoomPermissions(r, ludoLikeMeta, 2)
    expect(p.canStart).toBe(false)
    expect(p.canEditSettings).toBe(false)
    expect(p.canKick(r.members[0])).toBe(false)
  })

  it('collects choices taken by others only', () => {
    const r = room({ members: [member(1, { choice: 'a' }), member(2, { choice: 'b' })] })
    expect([...getRoomPermissions(r, ludoLikeMeta, 1).takenChoices]).toEqual(['b'])
  })
})

describe('WaitingView', () => {
  it('shows owner controls to the owner', () => {
    mount(room(), 1)
    expect(screen.getByRole('button', { name: 'Bắt đầu trận' })).toBeTruthy()
    expect(screen.getByTestId('owner-settings')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Mời user2 ra khỏi phòng/ })).toBeTruthy()
    // The owner cannot kick themselves.
    expect(screen.queryByRole('button', { name: /Mời user1 ra khỏi phòng/ })).toBeNull()
  })

  it('disables start and explains why when players are missing', () => {
    mount(room({ members: [member(1)] }), 1)
    expect((screen.getByRole('button', { name: 'Bắt đầu trận' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getAllByText(/Cần ít nhất 2 người chơi/).length).toBeGreaterThan(0)
  })

  it('hides owner controls from other members and shows the waiting message', () => {
    mount(room({ members: [member(1), member(2, { ready: true })], me: { role: 'player', state: 'ready', isOwner: false } }), 2)
    expect(screen.queryByRole('button', { name: 'Bắt đầu trận' })).toBeNull()
    expect(screen.queryByTestId('owner-settings')).toBeNull()
    expect(screen.getByText(/Đang chờ chủ phòng bắt đầu/)).toBeTruthy()
  })

  it('lets a contestant toggle ready and enables start once everyone is ready', () => {
    mount(room({ me: { role: 'player', state: 'ready', isOwner: false } }), 2)
    expect(screen.getByRole('button', { name: 'Sẵn sàng' })).toBeTruthy()
    cleanup()
    mount(room({ members: [member(1), member(2, { ready: true })], me: { role: 'player', state: 'ready', isOwner: false } }), 2)
    expect(screen.getByRole('button', { name: 'Hủy sẵn sàng' })).toBeTruthy()
    cleanup()
    mount(room({ members: [member(1), member(2, { ready: true })] }), 1)
    expect((screen.getByRole('button', { name: 'Bắt đầu trận' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('disables character options taken by someone else', () => {
    mount(room({ members: [member(1), member(2, { choice: 'b' })] }), 1)
    const taken = screen.getByRole('button', { name: /Gấu/ }) as HTMLButtonElement
    expect(taken.disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Sói/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('offers visitors a join button instead of member controls', () => {
    const { onJoin } = mount(room({ me: null }), null)
    expect(screen.queryByRole('button', { name: 'Bắt đầu trận' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Vào chơi' }))
    expect(onJoin).toHaveBeenCalledWith(false)
    fireEvent.click(screen.getByRole('button', { name: 'Vào xem' }))
    expect(onJoin).toHaveBeenLastCalledWith(true)
  })
})
