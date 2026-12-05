import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { RoomResponse, RoomStatus } from '../../../shared/api'
import { api } from '../../lib/api'
import { accentStyle } from '../../lib/accent'
import { formatMinutes } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { ApiRequestError, isErrorCode, messageForCode } from '../../lib/errors'
import { useGames } from '../../lib/games'
import { useChatUnread } from '../../lib/chatUnread'
import { usePolling } from '../../lib/usePolling'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { useVoice } from '../../lib/voice'
import { useRoomActions } from '../../components/useRoomActions'
import { ROOM_STATUS_LABEL, ROOM_STATUS_TONE } from '../../components/status'
import { Badge, Button, ConfirmDialog, ErrorState, IconButton, Modal, Skeleton, useToast } from '../../ui'
import { ChatIcon, ClockIcon, LockIcon } from '../../ui/icons'
import { NotFoundView } from '../NotFoundPage'
import { ChatPanel } from './ChatPanel'
import { FinishedView } from './FinishedView'
import { CountBadge } from '../../components/social/CountBadge'
import { PlayingView } from './PlayingView'
import { MicToggle, VoicePanel } from './VoicePanel'
import { WaitingView } from './WaitingView'

/** `matchWaitMs`: how long a finished room has waited for its match record (null = not waiting). */
export function pollInterval(status: RoomStatus | null, matchWaitMs: number | null): number | null {
  if (status === 'playing') return 2000
  if (status === 'waiting' || status === null) return 3000
  if (matchWaitMs === null) return null
  // Recording normally lands within seconds; a room that never records is not polled forever.
  if (matchWaitMs < 15_000) return 3000
  return matchWaitMs < 60_000 ? 10_000 : null
}

export function Component() {
  const { id } = useParams()
  const roomId = Number(id)
  const valid = Number.isInteger(roomId) && roomId > 0
  if (!valid) return <NotFoundView title="Không tìm thấy phòng" />
  // Keyed by room id so refs, state and chat reset when navigating between rooms.
  return <RoomBody key={roomId} roomId={roomId} />
}

function RoomBody({ roomId }: { roomId: number }) {
  const { user, loading: authLoading } = useAuth()
  const { get } = useGames()
  const navigate = useNavigate()
  const toast = useToast()
  const desktop = useMediaQuery('(min-width: 1024px)')
  const actions = useRoomActions()

  // membership: undefined = unknown (try sync), true = member, false = visitor (use the GET preview).
  const memberRef = useRef<boolean | undefined>(undefined)
  const [pollMs, setPollMs] = useState<number | null>(3000)
  const [chatOpen, setChatOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [leaveBusy, setLeaveBusy] = useState(false)

  const fetchRoom = useCallback(
    async (signal: AbortSignal): Promise<RoomResponse> => {
      let res: RoomResponse
      // Unknown membership: use the side-effect-free GET first; only members get the heartbeat sync.
      if (user && memberRef.current === true) {
        try {
          res = await api.sync(roomId, { signal })
          memberRef.current = true
        } catch (err) {
          if (!isErrorCode(err, 'not_member')) throw err
          memberRef.current = false
          res = await api.room(roomId, { signal })
        }
      } else {
        res = await api.room(roomId, { signal })
        memberRef.current = res.room.me !== null
      }
      return res
    },
    [roomId, user],
  )

  const sync = usePolling(fetchRoom, pollMs, {
    key: `room${roomId}|${user?.id ?? 0}`,
    enabled: !authLoading,
    hiddenIntervalMs: 10_000,
    maxBackoffMs: 15_000,
  })

  const { data, setData, refresh } = sync
  const room = data?.room
  const meta = room ? get(room.gameId) : undefined
  // The chat is unmounted while hidden (mobile drawer), so new messages are detected through the room poll.
  // Lets the chat skip its own request while the room poll reports nothing new. A finished room's chat
  // polls on its own so it still learns that the chat was closed.
  const chatNewest = data && data.room.status !== 'finished' ? data.chatLastId : undefined
  // Voice lives here, above the waiting/playing views, so switching views never drops the call.
  const voice = useVoice(roomId, user?.id ?? null, !!user && !!room?.me && room.status !== 'finished', (reason) => {
    if (reason === 'voice_quota_exceeded') toast.error(messageForCode(reason))
  })
  const chatUnread = useChatUnread(data?.chatLastId, desktop || chatOpen || data?.room.status === 'playing') // PlayingView owns the badge while playing

  const applyUpdate = useCallback(
    (res: RoomResponse) => {
      memberRef.current = res.room.me !== null
      setData(res)
    },
    [setData],
  )

  // Derive the poll cadence from the latest accepted data (never from aborted/stale fetches).
  useEffect(() => {
    if (!data) return
    const r = data.room
    const waiting = r.status === 'finished' && r.matchId === null
    setPollMs(pollInterval(r.status, waiting ? Math.max(0, data.serverNow - (r.endedAt ?? data.serverNow)) : null))
  }, [data])

  // Announce transitions: match start and being removed from the room.
  const prev = useRef<{ status: RoomStatus; member: boolean } | null>(null)
  useEffect(() => {
    if (!room) return
    const cur = { status: room.status, member: room.me !== null }
    const p = prev.current
    prev.current = cur
    if (!p) return
    if (p.member && !cur.member && !leaveBusy) toast.info('Bạn không còn ở trong phòng này.')
    if (p.status === 'waiting' && cur.status === 'playing' && cur.member) toast.success('Trận bắt đầu!')
  }, [room, toast, leaveBusy])

  // A deleted room (everyone idled out) is gone even when stale data is still on screen.
  if (isErrorCode(sync.error, 'not_found') || (sync.error && sync.data === undefined)) {
    if (sync.error instanceof ApiRequestError && sync.error.code === 'not_found') {
      return <NotFoundView title="Phòng không tồn tại" description="Phòng này đã bị xóa hoặc chưa từng tồn tại." />
    }
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <ErrorState error={sync.error} title="Không vào được phòng" onRetry={() => void refresh()} />
      </div>
    )
  }
  if (!room || !data) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-8" aria-busy="true">
        <Skeleton className="h-12 w-1/2" />
        <Skeleton className="h-72" />
      </div>
    )
  }

  const isMember = room.me !== null
  const showVoice = isMember && room.status !== 'finished'
  const reconnecting = sync.failures > 0

  const joinAs = (asSpectator: boolean) => {
    memberRef.current = undefined
    actions.join(room, { asSpectator, onJoined: () => void refresh() })
  }

  const leave = async () => {
    setLeaveBusy(true)
    try {
      await api.leave(room.id)
      navigate('/lobby')
    } catch (err) {
      toast.fromError(err)
      setLeaveBusy(false)
    }
  }

  const banner = reconnecting && (
    <div role="status" className="bg-amber-400/15 px-4 py-1.5 text-center text-xs text-amber-400">
      Mất kết nối tới máy chủ. Đang thử lại…
    </div>
  )

  // PLAYING: full-bleed match for members; visitors get a preview below.
  if (room.status === 'playing' && isMember) {
    return (
      <div style={accentStyle(meta?.accent ?? '#e1b75a')}>
        {/* Floats above immersive (full-viewport) matches too. */}
        {banner && <div className="fixed top-12 left-1/2 z-[36] -translate-x-1/2 overflow-hidden rounded-full shadow-lg">{banner}</div>}
        <PlayingView room={room} meta={meta} serverNow={data.serverNow} me={user} refresh={refresh} onRoomUpdate={applyUpdate} chatLastId={data.chatLastId} voice={voice} />
        {actions.dialog}
      </div>
    )
  }

  return (
    <div style={accentStyle(meta?.accent ?? '#e1b75a')}>
      {banner}
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="grid size-12 place-items-center rounded-card border border-(--accent)/40 bg-ink-850 text-2xl" aria-hidden="true">
              {meta?.icon}
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-3xl font-semibold text-paper-50">{room.name}</h1>
              <p className="flex flex-wrap items-center gap-2 text-sm text-paper-300">
                <Link to={`/games/${room.gameId}`} className="hover:text-brass-300">
                  {meta?.name ?? room.gameId}
                </Link>
                <Badge tone={ROOM_STATUS_TONE[room.status]}>{ROOM_STATUS_LABEL[room.status]}</Badge>
                <span className="inline-flex items-center gap-1">
                  <ClockIcon size={14} /> {formatMinutes(room.durationMinutes)}
                </span>
                {room.hasPassword && (
                  <span className="inline-flex items-center gap-1">
                    <LockIcon size={14} /> Có mật khẩu
                  </span>
                )}
              </p>
            </div>
            {isMember && room.status !== 'finished' && (
              <Button variant="ghost" onClick={() => setLeaving(true)}>
                Rời phòng
              </Button>
            )}
          </header>

          {room.status !== 'finished' && (
            <WaitingView
              room={room}
              meta={meta}
              myUserId={user?.id ?? null}
              onUpdate={applyUpdate}
              onJoin={joinAs}
              joining={actions.busyId === room.id}
            />
          )}
          {room.status === 'finished' && <FinishedView room={room} meta={meta} myUserId={user?.id ?? null} />}
        </div>

        {desktop && (
          <aside className="sticky top-6 flex h-[calc(100dvh-var(--nav-h)-3rem)] flex-col gap-3">
            {showVoice && <VoicePanel voice={voice} members={room.members} myUserId={user?.id ?? null} className="shrink-0" />}
            <ChatPanel roomId={room.id} canPost={isMember} className="min-h-0 flex-1" newestId={chatNewest} />
          </aside>
        )}
      </div>

      {!desktop && (
        <>
          {voice.joined && (
            <div className="fixed right-20 bottom-5 z-30">
              <MicToggle voice={voice} className="rounded-full bg-ink-800 shadow-lg ring-1 ring-ink-600" />
            </div>
          )}
          <div className="fixed right-4 bottom-4 z-30">
            <IconButton
              label={chatUnread > 0 ? `Mở trò chuyện (${chatUnread} tin mới)` : 'Mở trò chuyện'}
              onClick={() => setChatOpen(true)}
              className="size-12 rounded-full bg-brass-400 text-ink-950 shadow-brass hover:bg-brass-300 hover:text-ink-950"
            >
              <ChatIcon size={22} />
            </IconButton>
            <CountBadge count={chatUnread} className="ring-ink-950" />
          </div>
          <Modal open={chatOpen} onClose={() => setChatOpen(false)} title="Trò chuyện" variant="drawer">
            <div className="flex h-[60dvh] flex-col gap-3">
              {showVoice && <VoicePanel voice={voice} members={room.members} myUserId={user?.id ?? null} className="shrink-0" />}
              <ChatPanel roomId={room.id} canPost={isMember} className="min-h-0 flex-1" newestId={chatNewest} />
            </div>
          </Modal>
        </>
      )}

      <ConfirmDialog
        open={leaving}
        title="Rời phòng?"
        description="Bạn có thể vào lại sau nếu phòng còn chỗ."
        confirmLabel="Rời phòng"
        loading={leaveBusy}
        onClose={() => setLeaving(false)}
        onConfirm={() => void leave()}
      />
      {actions.dialog}
    </div>
  )
}
