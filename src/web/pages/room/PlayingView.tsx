import { Suspense, useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { RoomResponse, RoomView } from '../../../shared/api'
import type { GameMeta } from '../../../shared/games/types'
import type { AuthUser } from '../../lib/auth'
import { api } from '../../lib/api'
import { useServerClock } from '../../lib/clock'
import { cx } from '../../lib/cx'
import { useChatUnread } from '../../lib/chatUnread'
import { DmButton } from '../../components/social/DmButton'
import { CountBadge } from '../../components/social/CountBadge'
import { useMediaQuery } from '../../lib/useMediaQuery'
import type { VoiceControls } from '../../lib/voice'
import { WEB_GAMES } from '../../games'
import { Button, ConfirmDialog, Countdown, ErrorState, IconButton, Spinner, Tooltip, useToast } from '../../ui'
import { ChatIcon, DoorIcon, UsersIcon } from '../../ui/icons'
import { ChatPanel } from './ChatPanel'
import { MemberList } from './MemberList'
import { RoomErrorBoundary } from './RoomErrorBoundary'
import { MicToggle, VoicePanel } from './VoicePanel'

type Panel = 'chat' | 'standings' | null

/** Room buttons sitting in an immersive game's own header. */
const IMMERSIVE_BTN = 'size-8 rounded-full bg-ink-900/80 text-paper-50'
// Immersive games draw the clock straight over their backdrop (bright ones such as Ludo's snow scene):
// a dark pill keeps it readable whatever the scene.
const IMMERSIVE_CLOCK = 'h-8 rounded-full bg-ink-900/80 px-2.5 shadow-md ring-1 ring-black/30'

/**
 * Full-bleed match: slim top bar, the game's Match component, collapsible standings and chat.
 * Immersive games cover the whole viewport (site nav included) and show the room controls in their own header.
 */
export function PlayingView({
  room,
  meta,
  serverNow,
  me,
  refresh,
  onRoomUpdate,
  chatLastId,
  voice,
}: {
  room: RoomView
  meta: GameMeta | undefined
  serverNow: number
  me: AuthUser | null
  refresh: () => Promise<void>
  onRoomUpdate: (r: RoomResponse) => void
  /** Newest chat id from the room poll; drives the unread badge while the chat panel is closed. */
  chatLastId?: number
  /** Room voice (owned by the room page so it survives view changes). */
  voice?: VoiceControls
}) {
  const toast = useToast()
  const navigate = useNavigate()
  const desktop = useMediaQuery('(min-width: 1024px)')
  const now = useServerClock(serverNow)
  // Chat starts open so players see the room talk from the first move; either toggle closes it.
  const [panel, setPanel] = useState<Panel>('chat')
  const chatUnread = useChatUnread(chatLastId, panel === 'chat')
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const game = WEB_GAMES[room.gameId]
  const Match = game.Match
  const immersive = game.immersive === true
  const contestant = room.me?.role === 'player' && room.me.state !== 'eliminated'

  const onClockDone = useCallback(() => void refresh(), [refresh])

  const toggle = (p: Exclude<Panel, null>) => setPanel((cur) => (cur === p ? null : p))

  const leave = async () => {
    setBusy(true)
    try {
      if (contestant) await api.forfeit(room.id)
      else await api.leave(room.id)
      // Straight out, before any refresh can unmount this view (finished match, removed member). The
      // state flag tells the game's leave guard that this exit is already confirmed.
      navigate('/lobby', { state: { leftRoom: true } })
    } catch (err) {
      toast.fromError(err)
    } finally {
      setBusy(false)
    }
  }

  const panelBody =
    panel === 'chat' ? (
      <div className="flex h-full flex-col gap-2">
        {voice && room.me && <VoicePanel voice={voice} members={room.members} myUserId={me?.id ?? null} className="shrink-0" />}
        <ChatPanel roomId={room.id} canPost={room.me !== null} className="min-h-0 flex-1" onClose={() => setPanel(null)} newestId={chatLastId} />
      </div>
    ) : panel === 'standings' ? (
      <div className="h-full overflow-y-auto rounded-card border border-ink-700 bg-ink-850 p-4">
        <h2 className="mb-2 font-display text-base font-semibold text-paper-50">Bảng điểm</h2>
        <MemberList room={room} meta={meta} myUserId={me?.id ?? null} showProgress />
      </div>
    ) : null

  const controls = (
    <>
      {room.endsAt !== null && <Countdown endsAt={room.endsAt} now={now} onDone={onClockDone} className={immersive ? IMMERSIVE_CLOCK : undefined} />}
      {immersive && <DmButton className={IMMERSIVE_BTN} />}
      {voice?.joined && (
        <Tooltip text={voice.micOn ? 'Tắt mic' : 'Bật mic'}>
          <MicToggle voice={voice} size={immersive ? 'sm' : 'md'} className={cx(immersive && IMMERSIVE_BTN)} />
        </Tooltip>
      )}
      <Tooltip text="Bảng điểm">
        <IconButton label="Bảng điểm" aria-pressed={panel === 'standings'} className={cx(immersive && IMMERSIVE_BTN, panel === 'standings' && 'bg-ink-700 text-brass-300')} onClick={() => toggle('standings')}>
          <UsersIcon size={immersive ? 16 : 20} />
        </IconButton>
      </Tooltip>
      <Tooltip text="Trò chuyện">
        <IconButton label={chatUnread > 0 ? `Trò chuyện (${chatUnread} tin mới)` : 'Trò chuyện'} aria-pressed={panel === 'chat'} className={cx(immersive && IMMERSIVE_BTN, panel === 'chat' && 'bg-ink-700 text-brass-300')} onClick={() => toggle('chat')}>
          <ChatIcon size={immersive ? 16 : 20} />
        </IconButton>
        <CountBadge count={chatUnread} />
      </Tooltip>
      {room.me &&
        (immersive ? (
          <Tooltip text={contestant ? 'Bỏ cuộc' : 'Rời phòng'}>
            <IconButton label={contestant ? 'Bỏ cuộc' : 'Rời phòng'} className={IMMERSIVE_BTN} onClick={() => setLeaving(true)}>
              <DoorIcon size={16} />
            </IconButton>
          </Tooltip>
        ) : (
          <Button variant="ghost" size="sm" iconLeft={<DoorIcon size={16} />} onClick={() => setLeaving(true)}>
            {contestant ? 'Bỏ cuộc' : 'Rời phòng'}
          </Button>
        ))}
    </>
  )

  return (
    <div className={immersive ? 'fixed inset-0 z-[35] flex flex-col bg-ink-950' : 'flex h-[calc(100dvh-var(--nav-h))] flex-col'}>
      {!immersive && (
        <div className="flex items-center gap-3 border-b border-ink-700 bg-ink-900/90 px-3 py-2 sm:px-4">
          <span aria-hidden="true" className="text-xl">{meta?.icon}</span>
          <h1 className="min-w-0 flex-1 truncate font-display text-base font-semibold text-paper-50 sm:text-lg">{room.name}</h1>
          {controls}
        </div>
      )}

      {/* The chat / standings panel takes its own column (desktop) or strip under the game (mobile)
          and the game shrinks to fit: it never floats over the board, controls or effects. */}
      <div className={cx('flex min-h-0 flex-1', !desktop && 'flex-col')}>
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          {room.me ? (
            <RoomErrorBoundary>
              <Suspense fallback={<div className="grid h-full place-items-center"><Spinner size={32} label="Đang tải trận" /></div>}>
                <Match room={room} serverNow={serverNow} me={me} refresh={refresh} onRoomUpdate={onRoomUpdate} toolbar={immersive ? controls : undefined} />
              </Suspense>
            </RoomErrorBoundary>
          ) : (
            <div className="grid h-full place-items-center p-6">
              <ErrorState title="Bạn chưa ở trong phòng" error={new Error('not_member')} compact />
            </div>
          )}
        </div>
        {panel && (
          <aside
            aria-label={panel === 'chat' ? 'Trò chuyện' : 'Bảng điểm'}
            className={cx('shrink-0 animate-fade-in', desktop ? 'w-80 p-3' : 'h-[42dvh] p-2', immersive && 'bg-ink-950')}
          >
            {panelBody}
          </aside>
        )}
      </div>

      <ConfirmDialog
        open={leaving}
        title={contestant ? 'Bỏ cuộc trận này?' : 'Rời phòng?'}
        description={contestant ? 'Bạn sẽ bị loại khỏi trận, điểm hiện tại vẫn được giữ nguyên.' : 'Bạn sẽ ngừng xem trận này.'}
        confirmLabel={contestant ? 'Bỏ cuộc' : 'Rời phòng'}
        loading={busy}
        onClose={() => setLeaving(false)}
        onConfirm={() => void leave()}
      />
    </div>
  )
}
