import { useCallback, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { RoomSummary } from '../../shared/api'
import type { GameId } from '../../shared/games/types'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { ApiRequestError } from '../lib/errors'
import { ROOM_PASSWORD_MAX, ROOM_PASSWORD_MIN } from '../lib/validation'
import { Button, Modal, PasswordInput, useToast } from '../ui'

interface RoomActions {
  /** Join (or spectate) a room, asking for the password when it has one, then open it. */
  join: (room: Pick<RoomSummary, 'id' | 'name' | 'hasPassword'>, opts?: { asSpectator?: boolean; onJoined?: () => void }) => void
  quickPlay: (gameId: GameId) => Promise<void>
  /** Render once near the page root: it hosts the password dialog. */
  dialog: ReactNode
  busyId: number | 'quick' | null
}

/** Shared join / quick-play flow used by the home, game and lobby pages. */
export function useRoomActions(): RoomActions {
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const [busyId, setBusyId] = useState<number | 'quick' | null>(null)
  const [pending, setPending] = useState<{ room: Pick<RoomSummary, 'id' | 'name' | 'hasPassword'>; asSpectator: boolean; onJoined?: () => void } | null>(null)
  const [password, setPassword] = useState('')
  const [pwError, setPwError] = useState<string | null>(null)

  const needLogin = useCallback(() => {
    toast.info('Hãy đăng nhập để tham gia phòng.')
    navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`)
  }, [navigate, location, toast])

  const doJoin = useCallback(
    async (room: Pick<RoomSummary, 'id'>, asSpectator: boolean, pw?: string, onJoined?: () => void) => {
      setBusyId(room.id)
      try {
        await api.join(room.id, { password: pw || undefined, asSpectator: asSpectator || undefined })
        setPending(null)
        navigate(`/rooms/${room.id}`)
        onJoined?.()
      } catch (err) {
        if (err instanceof ApiRequestError && err.code === 'room_password') {
          setPwError('Mật khẩu phòng không đúng.')
        } else if (err instanceof ApiRequestError && err.code === 'locked_in_match') {
          toast.fromError(err)
        } else if (err instanceof ApiRequestError && err.code === 'room_full' && !asSpectator) {
          toast.error('Phòng đã đủ người chơi. Bạn có thể vào xem với tư cách khán giả.')
        } else {
          toast.fromError(err)
        }
      } finally {
        setBusyId(null)
      }
    },
    [navigate, toast],
  )

  const join = useCallback<RoomActions['join']>(
    (room, opts) => {
      if (!user) return needLogin()
      const asSpectator = !!opts?.asSpectator
      if (room.hasPassword) {
        setPassword('')
        setPwError(null)
        setPending({ room, asSpectator, onJoined: opts?.onJoined })
      } else {
        void doJoin(room, asSpectator, undefined, opts?.onJoined)
      }
    },
    [user, needLogin, doJoin],
  )

  const quickPlay = useCallback(
    async (gameId: GameId) => {
      if (!user) return needLogin()
      setBusyId('quick')
      try {
        const res = await api.quickPlay({ gameId })
        navigate(`/rooms/${res.room.id}`)
      } catch (err) {
        toast.fromError(err)
      } finally {
        setBusyId(null)
      }
    },
    [user, needLogin, navigate, toast],
  )

  const submitPassword = () => {
    if (!pending) return
    if (password.length < ROOM_PASSWORD_MIN || password.length > ROOM_PASSWORD_MAX) {
      setPwError(`Mật khẩu phòng dài từ ${ROOM_PASSWORD_MIN} đến ${ROOM_PASSWORD_MAX} ký tự.`)
      return
    }
    setPwError(null)
    void doJoin(pending.room, pending.asSpectator, password, pending.onJoined)
  }

  const dialog = (
    <Modal
      open={pending !== null}
      onClose={() => setPending(null)}
      title="Phòng có mật khẩu"
      description={pending ? `Nhập mật khẩu để vào "${pending.room.name}".` : undefined}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => setPending(null)}>
            Hủy
          </Button>
          <Button onClick={submitPassword} loading={busyId !== null && pending !== null && busyId === pending.room.id}>
            Vào phòng
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submitPassword()
        }}
      >
        <PasswordInput
          label="Mật khẩu phòng"
          autoComplete="off"
          data-autofocus
          value={password}
          error={pwError}
          onChange={(e) => setPassword(e.target.value)}
        />
      </form>
    </Modal>
  )

  return { join, quickPlay, dialog, busyId }
}
