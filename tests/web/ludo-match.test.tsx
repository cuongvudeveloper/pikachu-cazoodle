import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ToastProvider } from '../../src/web/ui'
import type { RoomResponse, RoomView } from '../../src/shared/api'
import { createLudoState } from '../../src/shared/games/ludo/engine'
import { parseLudoSettings } from '../../src/shared/games/ludo/settings'
import type { LudoState } from '../../src/shared/games/ludo/types'
import { describeEvent } from '../../src/web/games/ludo/events'
import LudoMatch from '../../src/web/games/ludo/Match'
import { member, room, user } from './fixtures'

const action = vi.fn()
vi.mock('../../src/web/lib/api', () => ({ api: { action: (...args: unknown[]) => action(...args) } }))

afterEach(() => {
  cleanup()
  action.mockReset()
})
beforeEach(() => {
  window.localStorage.setItem('ludo:muted', '1')
})

const NOW = 1_700_000_000_000

function build(over: Partial<LudoState>): RoomView {
  const settings = parseLudoSettings({})
  const base = createLudoState(settings, ['user1', 'user2'], NOW, () => 0)
  const gameState: LudoState = { ...base, ...over }
  return room({
    status: 'playing',
    settings,
    members: [member(1, { choice: 'ronaldo' }), member(2, { choice: 'messi' })],
    gameState,
  })
}

function mount(r: RoomView, meId = 1, onRoomUpdate = vi.fn()) {
  const refresh = vi.fn().mockResolvedValue(undefined)
  render(
    <ToastProvider>
      <LudoMatch room={r} serverNow={NOW} me={user(meId)} refresh={refresh} onRoomUpdate={onRoomUpdate} />
    </ToastProvider>,
  )
  return { refresh, onRoomUpdate }
}

describe('Ludo match', () => {
  it('enables the roll button only on my turn in the roll phase', () => {
    const r = build({ turn: 0, phase: 'roll', deadline: NOW + 30_000 })
    mount(r, 1)
    expect((screen.getByRole('button', { name: /Gieo xúc xắc/ }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText('Đến lượt bạn — gieo xúc xắc!')).toBeTruthy()
    cleanup()
    mount(r, 2)
    expect((screen.getByRole('button', { name: /Gieo xúc xắc/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Lượt đối thủ/)).toBeTruthy()
  })

  it('sends a roll through api.action and hands the response to onRoomUpdate', async () => {
    const r = build({ turn: 0, phase: 'roll', deadline: NOW + 30_000 })
    const response: RoomResponse = { room: r, serverNow: NOW, chatLastId: 0 }
    action.mockResolvedValue(response)
    const { onRoomUpdate } = mount(r, 1)
    fireEvent.click(screen.getByRole('button', { name: /Gieo xúc xắc/ }))
    await waitFor(() => expect(onRoomUpdate).toHaveBeenCalledWith(response))
    expect(action).toHaveBeenCalledWith(7, { type: 'roll' })
  })

  it('sends the move (with its die) when a legal horse is clicked', async () => {
    const base = createLudoState(parseLudoSettings({}), ['user1', 'user2'], NOW, () => 0)
    const seats = base.seats.map((s, i) => (i === 0 ? { ...s, horses: [10, -1, -1, -1] } : s))
    const r = build({ seats, turn: 0, phase: 'move', dice: [{ value: 3, used: false }], deadline: NOW + 30_000 })
    action.mockResolvedValue({ room: r, serverNow: NOW, chatLastId: 0 })
    mount(r, 1)
    expect(screen.getAllByRole('button', { name: /Ngựa \d của user1.*có thể đi/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /Ngựa 1 của user1/ }))
    await waitFor(() => expect(action).toHaveBeenCalledWith(7, { type: 'move', horse: 0, die: 0 }))
  })

  it('two dice: shows two dice and sends the chosen die; reverse sends dir -1', async () => {
    const settings = parseLudoSettings({ dice: '2', reverse: 'any' })
    const base = createLudoState(settings, ['user1', 'user2'], NOW, () => 0)
    const seats = base.seats.map((s, i) => (i === 0 ? { ...s, horses: [10, -1, -1, -1] } : s))
    const gameState: LudoState = { ...base, seats, turn: 0, phase: 'move', dice: [{ value: 2, used: false }, { value: 3, used: false }], deadline: NOW + 30_000 }
    const r = room({ status: 'playing', settings, members: [member(1, { choice: 'ronaldo' }), member(2, { choice: 'messi' })], gameState })
    action.mockResolvedValue({ room: r, serverNow: NOW, chatLastId: 0 })
    mount(r, 1)
    expect(screen.getAllByRole('img', { name: /Xúc xắc/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /Đi ngựa 1 tới đây \(\+3\)/ }))
    await waitFor(() => expect(action).toHaveBeenCalledWith(7, { type: 'move', horse: 0, die: 1 }))
    action.mockClear()
    fireEvent.click(screen.getByRole('button', { name: /Đi ngựa 1 tới đây \(↶2\)/ }))
    await waitFor(() => expect(action).toHaveBeenCalledWith(7, { type: 'move', horse: 0, die: 0, dir: -1 }))
  })

  it('toasts and refreshes when the action fails', async () => {
    const r = build({ turn: 0, phase: 'roll', deadline: NOW + 30_000 })
    action.mockRejectedValue(new Error('not_your_turn'))
    const { refresh } = mount(r, 1)
    fireEvent.click(screen.getByRole('button', { name: /Gieo xúc xắc/ }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('shows the event log in Vietnamese', () => {
    const r = build({
      turn: 1,
      log: [
        { type: 'roll', user: 'user1', values: [6] },
        { type: 'enter', user: 'user1', horse: 0 },
        { type: 'capture', user: 'user1', victim: 'user2', horse: 0 },
        { type: 'pass', user: 'user2', reason: 'timeout' },
      ],
      deadline: NOW + 30_000,
    })
    mount(r, 1)
    fireEvent.click(screen.getByRole('button', { name: 'Diễn biến' }))
    const list = screen.getByRole('list', { name: 'Diễn biến' })
    expect(list.textContent).toContain('user1 gieo được 6')
    expect(list.textContent).toContain('user1 đưa ngựa 1 ra khỏi chuồng')
    expect(list.textContent).toContain('user1 đá ngựa của user2 về chuồng')
    expect(list.textContent).toContain('user2 hết giờ, máy đi thay')
  })

  it('opens the guide with controls and the active settings', () => {
    mount(build({ deadline: NOW + 30_000 }))
    fireEvent.click(screen.getByRole('button', { name: /Hướng dẫn chơi/ }))
    expect(screen.getByRole('dialog', { name: 'Hướng dẫn chơi' })).toBeTruthy()
    expect(screen.getByText('Cách thao tác')).toBeTruthy()
    expect(screen.getByText('Gieo xúc xắc')).toBeTruthy()
    expect(screen.getByText('Gieo được 6')).toBeTruthy()
    expect(screen.getByText('Giới hạn thời gian mỗi lượt (giây)')).toBeTruthy()
  })

  it('shows a what-to-do hint only on the viewer\'s own turn', () => {
    mount(build({ deadline: NOW + 30_000 }), 1)
    expect(screen.getByText(/Bấm nút Gieo hoặc nhấn phím Space/)).toBeTruthy()
    cleanup()
    mount(build({ deadline: NOW + 30_000 }), 2)
    expect(screen.queryByText(/Bấm nút Gieo/)).toBeNull()
  })

  it('describes every event type', () => {
    const name = (u: string) => u
    expect(describeEvent({ type: 'roll', user: 'a', values: [3, 3] }, name)).toBe('a gieo được 3 + 3')
    expect(describeEvent({ type: 'home', user: 'a', horse: 2, step: 4 }, name)).toBe('a đưa ngựa 3 lên bậc 4')
    expect(describeEvent({ type: 'move', user: 'a', horse: 0, from: 3, to: 7, dir: 1 }, name)).toBe('a cho ngựa 1 tiến 4 ô')
    expect(describeEvent({ type: 'move', user: 'a', horse: 0, from: 7, to: 5, dir: -1 }, name)).toBe('a lùi ngựa 1 2 ô')
    expect(describeEvent({ type: 'extra', user: 'a' }, name)).toContain('thêm')
    expect(describeEvent({ type: 'pass', user: 'a', reason: 'no_move' }, name)).toContain('mất lượt')
    expect(describeEvent({ type: 'pass', user: 'a', reason: 'extra_cap' }, name)).toContain('mất lượt')
    expect(describeEvent({ type: 'win', user: 'a' }, name)).toContain('thắng')
    expect(describeEvent({ type: 'dropped', user: 'a' }, name)).toContain('bị loại')
  })

  it('shows the results with điểm chuồng and điểm đường when the game is over', () => {
    const base = createLudoState(parseLudoSettings({}), ['user1', 'user2'], NOW, () => 0)
    const seats = base.seats.map((s, i) => (i === 0 ? { ...s, horses: [58, 59, 60, 61] } : { ...s, horses: [56, 10, -1, -1] }))
    const r = build({ seats, phase: 'over', winner: 'user1', reason: 'finished', deadline: null })
    mount(r, 1)
    const table = screen.getByRole('table', { name: 'Xếp hạng' })
    expect(table.textContent).toContain('Điểm chuồng')
    expect(table.textContent).toContain('Điểm đường')
    expect(screen.getByText(/Bạn thắng!/)).toBeTruthy()
  })
})
