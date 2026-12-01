import { Suspense, useCallback, useState } from 'react'
import type { RoomResponse, RoomView } from '../../../shared/api'
import type { GameMeta } from '../../../shared/games/types'
import type { AuthUser } from '../../lib/auth'
import { api } from '../../lib/api'
import { useServerClock } from '../../lib/clock'
import { cx } from '../../lib/cx'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { WEB_GAMES } from '../../games'
import { Button, ConfirmDialog, Countdown, ErrorState, IconButton, Modal, Spinner, Tooltip, useToast } from '../../ui'
import { ChatIcon, DoorIcon, UsersIcon } from '../../ui/icons'
import { ChatPanel } from './ChatPanel'
import { MemberList } from './MemberList'
import { RoomErrorBoundary } from './RoomErrorBoundary'

type Panel = 'chat' | 'standings' | null

/** Full-bleed match: slim top bar, the game's Match component, collapsible standings and chat. */
export function PlayingView({
  room,
  meta,
  serverNow,
  me,
  refresh,
  onRoomUpdate,
}: {
  room: RoomView
  meta: GameMeta | undefined
  serverNow: number
  me: AuthUser | null
  refresh: () => Promise<void>
  onRoomUpdate: (r: RoomResponse) => void
}) {
  const toast = useToast()
  const desktop = useMediaQuery('(min-width: 1024px)')
  const now = useServerClock(serverNow)
  const [panel, setPanel] = useState<Panel>(null)
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const Match = WEB_GAMES[room.gameId].Match
  const contestant = room.me?.role === 'player' && room.me.state !== 'eliminated'

  const onClockDone = useCallback(() => void refresh(), [refresh])

  const toggle = (p: Exclude<Panel, null>) => setPanel((cur) => (cur === p ? null : p))

  const leave = async () => {
    setBusy(true)
    try {
      if (contestant) await api.forfeit(room.id)
      else await api.leave(room.id)
      await refresh()
      setLeaving(false)
    } catch (err) {
      toast.fromError(err)
    } finally {
      setBusy(false)
    }
  }

  const panelBody =
    panel === 'chat' ? (
      <ChatPanel roomId={room.id} canPost={room.me !== null} className="h-full" />
    ) : panel === 'standings' ? (
      <div className="h-full overflow-y-auto rounded-card border border-ink-700 bg-ink-850 p-4">
        <h2 className="mb-2 font-display text-base font-semibold text-paper-50">Bảng điểm</h2>
        <MemberList room={room} meta={meta} myUserId={me?.id ?? null} showProgress />
      </div>
    ) : null

  return (
    <div className="flex h-[calc(100dvh-var(--nav-h))] flex-col">
      <div className="flex items-center gap-3 border-b border-ink-700 bg-ink-900/90 px-3 py-2 sm:px-4">
        <span aria-hidden="true" className="text-xl">{meta?.icon}</span>
        <h1 className="min-w-0 flex-1 truncate font-display text-base font-semibold text-paper-50 sm:text-lg">{room.name}</h1>
        {room.endsAt !== null && <Countdown endsAt={room.endsAt} now={now} onDone={onClockDone} />}
        <Tooltip text="Bảng điểm">
          <IconButton label="Bảng điểm" aria-pressed={panel === 'standings'} className={cx(panel === 'standings' && 'bg-ink-700 text-brass-300')} onClick={() => toggle('standings')}>
            <UsersIcon size={20} />
          </IconButton>
        </Tooltip>
        <Tooltip text="Trò chuyện">
          <IconButton label="Trò chuyện" aria-pressed={panel === 'chat'} className={cx(panel === 'chat' && 'bg-ink-700 text-brass-300')} onClick={() => toggle('chat')}>
            <ChatIcon size={20} />
          </IconButton>
        </Tooltip>
        {room.me && (
          <Button variant="ghost" size="sm" iconLeft={<DoorIcon size={16} />} onClick={() => setLeaving(true)}>
            {contestant ? 'Bỏ cuộc' : 'Rời phòng'}
          </Button>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1 overflow-hidden">
          {room.me ? (
            <RoomErrorBoundary>
              <Suspense fallback={<div className="grid h-full place-items-center"><Spinner size={32} label="Đang tải trận đấu" /></div>}>
                <Match room={room} serverNow={serverNow} me={me} refresh={refresh} onRoomUpdate={onRoomUpdate} />
              </Suspense>
            </RoomErrorBoundary>
          ) : (
            <div className="grid h-full place-items-center p-6">
              <ErrorState title="Bạn chưa ở trong phòng" error={new Error('not_member')} compact />
            </div>
          )}
        </div>
        {desktop && panel && <aside className="w-80 shrink-0 animate-fade-in p-3 pl-0">{panelBody}</aside>}
      </div>

      {!desktop && (
        <Modal open={panel !== null} onClose={() => setPanel(null)} title={panel === 'chat' ? 'Trò chuyện' : 'Bảng điểm'} variant="drawer">
          <div className="h-[60dvh]">{panelBody}</div>
        </Modal>
      )}

      <ConfirmDialog
        open={leaving}
        title={contestant ? 'Bỏ cuộc trận này?' : 'Rời phòng?'}
        description={contestant ? 'Bạn sẽ bị loại khỏi trận và điểm hiện tại được giữ nguyên.' : 'Bạn sẽ ngừng theo dõi trận đấu này.'}
        confirmLabel={contestant ? 'Bỏ cuộc' : 'Rời phòng'}
        loading={busy}
        onClose={() => setLeaving(false)}
        onConfirm={() => void leave()}
      />
    </div>
  )
}
