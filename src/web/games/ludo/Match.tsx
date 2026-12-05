import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { listLegalMoves } from '../../../shared/games/ludo/engine'
import { parseLudoSettings } from '../../../shared/games/ludo/settings'
import type { LudoAction, LudoState } from '../../../shared/games/ludo/types'
import { api } from '../../lib/api'
import { useServerClock } from '../../lib/clock'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { Spinner, Tooltip, useToast } from '../../ui'
import type { MatchProps } from '../types'
import { Board } from './Board'
import { EventDrawer } from './EventLog'
import { describeEvent } from './events'
import { useFreshestState } from './freshest'
import { HorseIcon } from './HorsePiece'
import { BookIcon, LogIcon, SpeakerIcon } from './icons'
import { LudoStyles } from './LudoStyles'
import { lastActionRolled } from './announce'
import { KICK_FLIGHT_S, KICK_IMPACT_S, KICK_STAGGER_S, useKickSequence } from './kick'
import { transitionMs, usePlayback } from './playback'
import { Ambient, MatchFx } from './MatchFx'
import { actionOf, PASS_ACTION, toBoardMoves } from './moves'
import { ResultsDialog } from './ResultsDialog'
import { SCENE_PAGE_BG, sceneTheme } from './scenes'
import { RulesModal } from './RulesModal'
import { buildSeatInfos, readLudoState } from './seats'
import { playSfx, useMuted, type Sfx } from './sound'
import { TurnHud } from './TurnHud'
import { LazyBoard3D, ViewToggle, prefetchBoard3D, useLudoView } from './three'
import { MATCH_HEADER_TOOLS } from '../matchHeader'

const TYPING = /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/

// How long a roll's dice animation runs before anything else plays: the 3D throw
// (drop + three bounces, ~1.0s in Board3D) and the 2D CSS tumble (700ms in LudoStyles).
const DICE_SETTLE_3D_MS = 1050
const DICE_SETTLE_2D_MS = 700
// Kick after the attacker lands: the 2D projectile + victim flight, the 3D knock-back hop.
const KICK_2D_MS = (KICK_IMPACT_S + KICK_FLIGHT_S + KICK_STAGGER_S) * 1000
const KICK_3D_MS = 620
// Pause before a forced move plays itself, so the single hint is visible for a moment.
const AUTO_MOVE_MS = 450

const HEADER_BTN =
  'inline-flex h-8 items-center gap-1.5 rounded-full bg-[#3d1218]/90 px-2.5 text-sm font-semibold text-[#fbeee6] transition hover:bg-[#5c1f28] aria-pressed:ring-2 aria-pressed:ring-[#f5c842]'

/** Which sound cue the newest events of `state` call for. */
function cueFor(state: LudoState): Sfx | null {
  const tail = state.log.slice(-4)
  if (tail.some((e) => e.type === 'capture')) return 'capture'
  if (tail.some((e) => e.type === 'home' || e.type === 'win')) return 'finish'
  return lastActionRolled(state.log) ? 'roll' : 'move'
}

export default function LudoMatch({ room, serverNow, me, refresh, onRoomUpdate, toolbar }: MatchProps) {
  const toast = useToast()
  const now = useServerClock(serverNow)
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [muted, toggleMuted] = useMuted()
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [logOpen, setLogOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [spins, setSpins] = useState(0)
  const [resultsOpen, setResultsOpen] = useState(true)

  const { view } = useLudoView()
  useEffect(() => prefetchBoard3D(), [])
  const latest = useFreshestState(readLudoState(room))
  // Each snapshot waits until the previous one's animations (dice, walk, kick) have finished.
  const msFor = useCallback(
    (prev: LudoState, next: LudoState) =>
      transitionMs(prev, next, {
        reduced,
        diceMs: view === '3d' ? DICE_SETTLE_3D_MS : DICE_SETTLE_2D_MS,
        kickMs: view === '3d' ? KICK_3D_MS : KICK_2D_MS,
      }),
    [reduced, view],
  )
  const { state, animating } = usePlayback(latest, msFor)
  const settings = useMemo(() => parseLudoSettings(room.settings), [room.settings])
  // Rebuilt on every poll (new room object); keep the old array while its content is unchanged so the
  // boards (memoised) skip the re-render.
  const builtInfos = useMemo(() => (state ? buildSeatInfos(state, room) : []), [state, room])
  const infosRef = useRef(builtInfos)
  if (infosRef.current !== builtInfos && JSON.stringify(infosRef.current) !== JSON.stringify(builtInfos)) infosRef.current = builtInfos
  const infos = infosRef.current
  const kick = useKickSequence(state, infos, reduced)

  const mine = infos.find((i) => i.seat.username === me?.username)
  const turn = state ? infos[state.turn] : undefined
  const myTurn = !!state && !!mine && mine.idx === state.turn && state.phase !== 'over' && !mine.seat.eliminated
  const legal = useMemo(() => (state && myTurn && mine ? toBoardMoves(listLegalMoves(state, settings), mine.seat.seat, mine.seat.seat) : []), [state, settings, myTurn, mine])
  // Nothing can be played until the board has finished animating the newest actions.
  const canRoll = myTurn && state?.phase === 'roll' && !animating
  const canPass = settings.allowPass && myTurn && state?.phase === 'move' && !animating && !busy
  const viewSeat = mine?.seat.seat ?? 0
  const moveCount = state?.moveCount
  const rolled = state ? lastActionRolled(state.log) : false
  const shownLegal = useMemo(() => (animating ? [] : legal), [animating, legal])
  const nameOf = useCallback((username: string) => infos.find((i) => i.seat.username === username)?.name ?? username, [infos])

  const act = useCallback(
    async (body: LudoAction) => {
      if (busyRef.current) return
      busyRef.current = true
      setBusy(true)
      try {
        onRoomUpdate(await api.action(room.id, body))
      } catch (err) {
        toast.fromError(err)
        await refresh().catch(() => undefined)
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    },
    [room.id, onRoomUpdate, refresh, toast],
  )
  const roll = useCallback(() => void act({ type: 'roll' }), [act])
  const pass = useCallback(() => void act(PASS_ACTION), [act])
  const move = useCallback(
    (key: string) => {
      const found = shownLegal.find((m) => m.key === key)
      if (found) void act(actionOf(found.move))
    },
    [act, shownLegal],
  )

  // Only one way to play the roll: play it automatically once the dice have settled.
  const autoPlayed = useRef<number | null>(null)
  useEffect(() => {
    if (settings.allowPass || busy || animating || !state || state.phase !== 'move' || shownLegal.length !== 1) return
    if (autoPlayed.current === state.moveCount) return
    const only = shownLegal[0]
    const at = state.moveCount
    const t = setTimeout(() => {
      autoPlayed.current = at
      void act(actionOf(only.move))
    }, AUTO_MOVE_MS)
    return () => clearTimeout(t)
  }, [settings.allowPass, busy, animating, state, shownLegal, act])

  // Newest roll identity (the log only keeps the last events, so remember when one arrived).
  useEffect(() => {
    if (rolled && moveCount !== undefined) setSpins((n) => n + 1)
  }, [rolled, moveCount])

  // Sound cues: one per accepted action, plus a ping when the turn becomes mine.
  const seenMoves = useRef<number | null>(null)
  const wasMyTurn = useRef(false)
  useEffect(() => {
    if (!state) return
    if (seenMoves.current !== null && seenMoves.current !== state.moveCount) {
      const cue = cueFor(state)
      if (cue) playSfx(cue)
    }
    seenMoves.current = state.moveCount
  }, [state])
  useEffect(() => {
    if (myTurn && !wasMyTurn.current) playSfx('turn')
    wasMyTurn.current = myTurn
  }, [myTurn])

  // Keyboard: Space/Enter rolls, 1-4 plays that horse's first move.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      const target = e.target as HTMLElement | null
      if (target && (TYPING.test(target.tagName) || target.isContentEditable || target.getAttribute('role') === 'button' || target.closest('[role="dialog"]'))) return
      if ((e.key === ' ' || e.key === 'Enter') && canRoll) {
        e.preventDefault()
        roll()
      } else if ((e.key === 'p' || e.key === 'P') && canPass) {
        e.preventDefault()
        pass()
      } else if (/^[1-4]$/.test(e.key)) {
        const first = shownLegal.find((m) => m.horse === Number(e.key) - 1)
        if (first) {
          e.preventDefault()
          move(first.key)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canRoll, canPass, shownLegal, roll, pass, move])

  if (!state) {
    return (
      <div className="grid h-full place-items-center">
        <Spinner size={32} label="Đang tải trận…" />
      </div>
    )
  }

  const lastEvent = state.log[state.log.length - 1]
  const diceCount = settings.dice === '2' ? 2 : 1

  return (
    <div
      className="relative h-full w-full overflow-hidden text-[#fbeee6]"
      style={{ background: SCENE_PAGE_BG[sceneTheme(settings.scene)] }}
    >
      <LudoStyles />
      {view !== '3d' && <Ambient reduced={reduced} />}
      {view === '3d' ? (
        // The 3D table fills the whole screen; the dice are thrown onto it.
        <div className="absolute inset-0">
          <Suspense fallback={<div className="grid h-full place-items-center"><Spinner size={32} label="Đang tải bàn cờ 3D…" /></div>}>
            <LazyBoard3D state={state} settings={settings} infos={infos} viewSeat={viewSeat} legalMoves={shownLegal} busy={busy} reducedMotion={reduced} diceCount={diceCount} spins={spins} held={kick.held} onMove={move} />
          </Suspense>
        </div>
      ) : (
        <div className="ludo-area absolute inset-x-0 bottom-0 top-11">
          <div className="ludo-board">
            <Board state={state} infos={infos} viewSeat={viewSeat} legalMoves={shownLegal} busy={busy} reducedMotion={reduced} held={kick.held} kick={kick.active} onMove={move} />
          </div>
        </div>
      )}

      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-11 items-center gap-3 px-3 sm:px-4 [&>*]:pointer-events-auto">
        <HorseIcon color="#f5c842" className="size-6" />
        <span className="hidden whitespace-nowrap font-display text-lg font-bold sm:inline">Cờ cá ngựa</span>
        <div className={MATCH_HEADER_TOOLS}>
          <ViewToggle />
          {toolbar}
          <Tooltip text={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}>
            <button type="button" className={HEADER_BTN} aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'} aria-pressed={muted} onClick={toggleMuted}>
              <SpeakerIcon muted={muted} />
            </button>
          </Tooltip>
          <button type="button" className={HEADER_BTN} aria-pressed={logOpen} aria-label="Diễn biến" onClick={() => setLogOpen((x) => !x)}>
            <LogIcon /> <span className="hidden sm:inline">Diễn biến</span>
          </button>
          <button type="button" className={HEADER_BTN} aria-label="Hướng dẫn chơi" onClick={() => setRulesOpen(true)}>
            <BookIcon /> <span className="hidden sm:inline">Hướng dẫn</span>
          </button>
        </div>
      </header>

      <TurnHud
        state={state}
        infos={infos}
        turn={turn}
        mine={mine}
        turnSeconds={settings.turnSeconds}
        reducedMotion={reduced}
        legalCount={shownLegal.length}
        dice={state.dice}
        diceCount={diceCount}
        showDice={view !== '3d'}
        spins={spins}
        canRoll={canRoll}
        busy={busy}
        now={now}
        onRoll={roll}
        allowPass={settings.allowPass}
        canPass={canPass}
        onPass={pass}
      />
      <MatchFx state={state} infos={infos} me={me?.username ?? null} reduced={reduced} nameOf={nameOf} kick={kick.active} />
      {lastEvent && (
        <p aria-live="polite" className="sr-only">
          {describeEvent(lastEvent, nameOf)}
        </p>
      )}

      <EventDrawer open={logOpen} onClose={() => setLogOpen(false)} state={state} nameOf={nameOf} />
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} settings={settings} />
      <ResultsDialog open={resultsOpen} onClose={() => setResultsOpen(false)} state={state} infos={infos} myUsername={me?.username ?? null} />
    </div>
  )
}
