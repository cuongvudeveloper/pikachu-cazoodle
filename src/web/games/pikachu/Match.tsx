import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useBlocker, useNavigate } from 'react-router-dom'
import type { EnterResponse } from '../../../shared/api'
import { isValidBoards } from '../../../shared/games/pikachu/board'
import { parsePikachuSettings } from '../../../shared/games/pikachu/settings'
import { api } from '../../lib/api'
import { useServerClock } from '../../lib/clock'
import { ApiRequestError, errorMessage, isErrorCode } from '../../lib/errors'
import { formatNumber } from '../../lib/format'
import { Badge, Button, ConfirmDialog, useSecondsLeft, useToast } from '../../ui'
import type { MatchProps } from '../types'
import { useSpriteReady } from './assets'
import { Controls } from './Controls'
import { PikachuDialogs } from './Dialogs'
import type { PikachuDialog } from './Dialogs'
import { PikachuFrame, THEME_COUNT } from './PikachuFrame'
import type { BoardView, Cell } from './boardView'
import { ProgressSender, enterOnce } from './progressSync'
import type { PikachuSession, SessionConfig } from './session'
import { SpectatorGrid } from './SpectatorGrid'
import { sound } from './sound'
import { useDialogPause } from './useDialogPause'
import { usePikachuSession } from './usePikachuSession'
import { useRoomWarnings } from './useRoomWarnings'

/** Heartbeat: the server eliminates a contestant who stays silent for 90 s (STALE_PLAYER_MS). */
const HEARTBEAT_MS = 1500
/** While the tab is hidden the board is paused, so a slow heartbeat keeps the player present. */
const HIDDEN_HEARTBEAT_MS = 10_000

interface EndedInfo {
  reason: 'time_up' | 'room_over'
  score: number
  level: number
}

function StateCard({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="pk-card-state" role="alert">
      <h2 className="font-display text-xl font-semibold text-paper-50">{title}</h2>
      <p className="text-sm text-paper-200">{children}</p>
      {action}
    </div>
  )
}

/** The player who is in the match: plays the board and reports progress. */
function ContestantMatch({
  room,
  serverNow,
  refresh,
  onRoomUpdate,
  onEnded,
}: MatchProps & { onEnded: (info: EndedInfo) => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const spriteReady = useSpriteReady()
  const now = useServerClock(serverNow)
  const [view, setView] = useState<BoardView | null>(null)
  const [entry, setEntry] = useState<EnterResponse | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  const [dialog, setDialog] = useState<PikachuDialog | null>(null)
  const [localEnd, setLocalEnd] = useState<EndedInfo | null>(null)

  const sessionRef = useRef<PikachuSession | null>(null)
  /** True once the match is over for this player: no more heartbeats and no exit beacon. */
  const doneRef = useRef(false)
  /** Set by the first finish(): time_up and the room clock both end the run, only one may act. */
  const finishingRef = useRef(false)
  const eliminated = room.me?.state === 'eliminated'
  const live = useRef({ onRoomUpdate, refresh, onEnded, navigate, eliminated })
  useEffect(() => {
    live.current = { onRoomUpdate, refresh, onEnded, navigate, eliminated }
  })

  // Enter the match once; the boards come back only for the first entry.
  useEffect(() => {
    let cancelled = false
    enterOnce(room.id).then(
      (r) => {
        if (!cancelled) setEntry(r)
      },
      (err: unknown) => {
        if (cancelled) return
        if (isErrorCode(err, 'unauthorized')) live.current.navigate('/login')
        setError(err)
      },
    )
    return () => {
      cancelled = true
    }
  }, [room.id, attempt])

  const sender = useMemo(
    () =>
      new ProgressSender(async () => {
        const progress = sessionRef.current?.progress()
        if (!progress || doneRef.current) return
        try {
          const res = await api.progress(room.id, progress)
          live.current.onRoomUpdate(res)
          if (res.room.status === 'finished' || res.room.me?.state === 'eliminated') {
            doneRef.current = true
            sessionRef.current?.stop()
          }
        } catch (err) {
          if (isErrorCode(err, 'unauthorized')) {
            doneRef.current = true
            live.current.navigate('/login')
          } else if (isErrorCode(err, 'eliminated', 'not_playing', 'room_finished', 'not_member')) {
            doneRef.current = true
            sessionRef.current?.stop()
            void live.current.refresh()
          }
        }
      }),
    [room.id],
  )

  const config = useMemo<SessionConfig | null>(
    () =>
      entry
        ? {
            mode: 'room',
            settings: parsePikachuSettings(entry.settings),
            rng: Math.random,
            boards: isValidBoards(entry.boards) ? entry.boards : undefined,
            waitForSize: false,
          }
        : null,
    [entry],
  )

  /** Final progress, then stop everything for this player. Returns once the last write landed. */
  const finish = useCallback(async () => {
    if (finishingRef.current) return false
    finishingRef.current = true
    sessionRef.current?.stop()
    sender.request()
    // Queued: no further heartbeat may start a newer write behind the final one.
    sender.halt()
    await sender.drain()
    doneRef.current = true
    return true
  }, [sender])

  const { session, hud } = usePikachuSession({
    view,
    enabled: spriteReady,
    config,
    hooks: {
      onToast: (m) => toast.info(m),
      onSync: () => sender.request(),
      onLevelCleared: (i) => setDialog({ kind: 'cleared', ...i }),
      onGameOver: (i) => {
        if (i.reason !== 'time_up') {
          // Deadlock without shuffle lives: the run is over but the player stays in the standings.
          setDialog({ kind: 'over', reason: i.reason, score: i.score, level: i.level })
          return
        }
        if (finishingRef.current) return
        const info: EndedInfo = { reason: 'time_up', score: i.score, level: i.level }
        setLocalEnd(info)
        live.current.onEnded(info)
        void (async () => {
          if (!(await finish())) return
          // The server marks the player eliminated, which is the same outcome as the original's
          // "back to the room page and go silent".
          await api.forfeit(room.id).catch(() => undefined)
          await live.current.refresh()
        })()
      },
    },
  })

  useEffect(() => {
    sessionRef.current = session
  }, [session])
  useDialogPause(session, dialog !== null)

  // Heartbeat and tab visibility.
  useEffect(() => {
    if (!session) return
    let last = Date.now()
    const beat = () => {
      last = Date.now()
      sender.request()
    }
    beat()
    const timer = setInterval(() => {
      if (doneRef.current) return
      if (document.hidden && Date.now() - last < HIDDEN_HEARTBEAT_MS) return
      beat()
    }, HEARTBEAT_MS)
    const onVisible = () => {
      if (!document.hidden && !doneRef.current) beat()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [session, sender])

  // Leaving the match page by in-app navigation eliminates the player (as the original did), so ask
  // first. Plain unmounts (StrictMode, status change) never forfeit; only a confirmed navigation does.
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }: { currentLocation: { pathname: string }; nextLocation: { pathname: string; state?: unknown } }) =>
        currentLocation.pathname !== nextLocation.pathname &&
        // The room page's own confirmed leave / forfeit already went through the server.
        (nextLocation.state as { leftRoom?: boolean } | null)?.leftRoom !== true &&
        sessionRef.current !== null &&
        !doneRef.current &&
        !finishingRef.current &&
        !live.current.eliminated,
      [],
    ),
  )
  const [leaveBusy, setLeaveBusy] = useState(false)
  const confirmLeave = async () => {
    if (blocker.state !== 'blocked') return
    setLeaveBusy(true)
    doneRef.current = true
    finishingRef.current = true
    sender.halt()
    await api.forfeit(room.id).catch(() => undefined)
    setLeaveBusy(false)
    blocker.proceed()
  }

  // Closing the tab forfeits, unless the match already ended normally.
  useEffect(() => {
    const onHide = () => {
      if (sessionRef.current && !doneRef.current && !live.current.eliminated) api.forfeitBeacon(room.id)
    }
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [room.id])

  // Room clock and its warnings.
  const secondsLeft = useSecondsLeft(room.endsAt, now)
  useRoomWarnings(
    secondsLeft,
    (cue, minutes) => {
      sound.play(cue)
      toast.info(`Phòng còn ${minutes} phút`)
    },
    session !== null && !localEnd,
  )
  useEffect(() => {
    if (secondsLeft !== 0 || !session || doneRef.current || finishingRef.current) return
    const s = session.hud
    const info: EndedInfo = { reason: 'room_over', score: s?.score ?? 0, level: s?.level ?? 1 }
    setLocalEnd(info)
    live.current.onEnded(info)
    void finish().then((first) => (first ? live.current.refresh() : undefined))
  }, [secondsLeft, session, finish])

  const onCell = useCallback((c: Cell) => session?.pick(c.i, c.j), [session])
  const theme = (room.id % THEME_COUNT) + 1

  let overlay: ReactNode = null
  if (error) {
    overlay =
      error instanceof ApiRequestError && error.code === 'eliminated' ? (
        <StateCard
          title="Bạn đã bị loại"
          action={<Button onClick={() => void refresh()}>Về phòng</Button>}
        >
          Bạn đã rời trận nên bị loại. Mỗi người chỉ được vào bàn một lần: tải lại trang hoặc mở trận ở một tab khác
          cũng tính là rời trận.
        </StateCard>
      ) : (
        <StateCard
          title="Không vào được bàn"
          action={
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setError(null)
                  setAttempt((n) => n + 1)
                }}
              >
                Thử lại
              </Button>
              <Button variant="ghost" onClick={() => void refresh()}>
                Về phòng
              </Button>
            </div>
          }
        >
          {errorMessage(error)}
        </StateCard>
      )
  } else if (localEnd) {
    overlay = (
      <StateCard
        title={localEnd.reason === 'time_up' ? 'Hết giờ' : 'Hết giờ phòng'}
        action={<Button onClick={() => void refresh()}>Về phòng</Button>}
      >
        {localEnd.reason === 'time_up'
          ? `Thời gian của bàn ${localEnd.level} đã hết. `
          : 'Trận đấu đã kết thúc. '}
        Điểm của bạn: <b className="text-brass-300">{formatNumber(localEnd.score)}</b> (bàn {localEnd.level}). Đang chờ
        kết quả cuối cùng.
      </StateCard>
    )
  }

  return (
    <>
      <PikachuFrame
        className="h-full w-full"
        theme={theme}
        hud={hud}
        roomSeconds={secondsLeft}
        loading={!error && (!entry || !spriteReady || !session)}
        onView={setView}
        onCell={onCell}
        overlay={overlay}
        banner={
          hud?.gameOver === 'no_shuffles' && !dialog ? (
            <Badge tone="lacquer">Hết lượt đổi: ván của bạn đã dừng, điểm vẫn được giữ trong bảng xếp hạng</Badge>
          ) : null
        }
        controls={<Controls hud={hud} onShuffle={() => session?.shuffle()} onHint={() => session?.hint()} />}
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Rời trận?"
        description="Rời trận sẽ bị loại. Bạn chắc chứ?"
        confirmLabel="Rời trận"
        loading={leaveBusy}
        onClose={() => blocker.state === 'blocked' && blocker.reset()}
        onConfirm={() => void confirmLeave()}
      />
      <PikachuDialogs
        dialog={dialog}
        mode="room"
        sizeMode="full"
        cols={16}
        rows={9}
        anonymousHint={false}
        onClose={() => setDialog(null)}
        onContinue={() => {
          session?.continueToNextLevel()
          setDialog(null)
        }}
        onReplay={() => setDialog(null)}
        onSizeMode={() => undefined}
      />
    </>
  )
}

/** Spectators and eliminated players: live mini boards of the contestants. */
function Spectating({ room, me, ended }: MatchProps & { ended: EndedInfo | null }) {
  const out = room.me?.state === 'eliminated'
  let note: ReactNode = null
  if (ended?.reason === 'time_up') {
    note = (
      <>
        Hết giờ ở bàn {ended.level} với <b className="text-brass-300">{formatNumber(ended.score)}</b> điểm. Bạn có thể
        xem các bàn cờ còn lại.
      </>
    )
  } else if (out) {
    note = 'Bạn đã bị loại khỏi trận này. Bạn vẫn có thể xem các bàn cờ trực tiếp.'
  }
  return (
    <div className="pk-spectate">
      {note && (
        <p role="status" className="pk-note">
          {note}
        </p>
      )}
      <SpectatorGrid room={room} meId={me?.id ?? null} />
    </div>
  )
}

export default function PikachuMatch(props: MatchProps) {
  const { room } = props
  const contestant = room.me?.role === 'player' && room.me.state !== 'eliminated'
  const [ended, setEnded] = useState<EndedInfo | null>(null)
  if (contestant) return <ContestantMatch {...props} onEnded={setEnded} />
  return <Spectating {...props} ended={ended} />
}
