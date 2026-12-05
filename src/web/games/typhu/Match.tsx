// Cờ tỷ phú match (immersive). The board is the 2D grid or, with the Ludo 2D/3D switch on 3D, the
// table on the room's backdrop with each player's character as the token. The HUD (players, action
// box, selected square) sits beside the board on wide screens and below it on phones.
//
// Like the Ludo match, accepted states are played back one at a time (./playback): the dice are
// thrown first, then the token hops square by square, and only then do the buttons come back.
// Sounds, the turn banner, event callouts and the victory confetti follow the displayed state.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { parseTyphuSettings } from '../../../shared/games/typhu/settings'
import type { TyphuAction, TyphuState } from '../../../shared/games/typhu/types'
import { api } from '../../lib/api'
import { useServerClock } from '../../lib/clock'
import { cx } from '../../lib/cx'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { Spinner, Tooltip, useToast } from '../../ui'
import type { MatchProps } from '../types'
import { newEvents } from '../ludo/announce'
import { BookIcon, LogIcon, SpeakerIcon } from '../ludo/icons'
import { LudoStyles } from '../ludo/LudoStyles'
import { Ambient } from '../ludo/MatchFx'
import { playSfx, useMuted, type Sfx } from '../ludo/sound'
import { SCENE_PAGE_BG, sceneTheme } from '../ludo/scenes'
import { prefetchBoard3D, useLudoView, ViewToggle } from '../ludo/three'
import { Board2D } from './Board2D'
import { LogDialog, ResultsDialog, RulesDialog, TradeDialog } from './Dialogs'
import { buildInfos, describeEvent, readTyphuState } from './model'
import { TyphuFx, TyphuStyles } from './Fx'
import { DICE_2D_MS, DICE_3D_MS, transitionMs } from './motion'
import { ActionBox, BoardCenter, PANEL, PlayersList, SquareCard } from './Panel'
import { usePlayback, useTokenWalk } from './playback'
import { MATCH_HEADER_TOOLS } from '../matchHeader'

const LazyBoard3D = lazy(() => import('./Board3D'))

const HEADER_BTN =
  'inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0f3d2a]/90 px-2.5 text-sm font-semibold text-paper-50 transition hover:bg-[#1a5c40] aria-pressed:ring-2 aria-pressed:ring-brass-400'

/** Sound cue for the newest events of a displayed state. */
function cueFor(events: readonly TyphuState['log'][number][]): Sfx | null {
  const has = (...types: string[]) => events.some((e) => types.includes(e.type))
  if (has('bankrupt', 'jail', 'rent')) return 'capture'
  if (has('win', 'buy', 'won', 'build', 'pot', 'traded')) return 'finish'
  if (has('roll')) return 'roll'
  return events.length > 0 ? 'move' : null
}

/** Keeps the newest state by moveCount: a slow poll never rolls the board back. */
function useFreshest(incoming: TyphuState | null): TyphuState | null {
  const [latest, setLatest] = useState(incoming)
  if (incoming && incoming !== latest && (!latest || incoming.moveCount >= latest.moveCount)) setLatest(incoming)
  return latest
}

export default function TyphuMatch({ room, serverNow, me, refresh, onRoomUpdate, toolbar }: MatchProps) {
  const toast = useToast()
  const now = useServerClock(serverNow)
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const wide = useMediaQuery('(min-width: 1024px)')
  const { view } = useLudoView()
  useEffect(() => prefetchBoard3D(), [])
  const [muted, toggleMuted] = useMuted()
  const latest = useFreshest(readTyphuState(room))
  const msFor = useCallback(
    (prev: TyphuState, next: TyphuState) => transitionMs(prev, next, { reduced, diceMs: view === '3d' ? DICE_3D_MS : DICE_2D_MS }),
    [reduced, view],
  )
  const { state, animating } = usePlayback(latest, msFor)
  const spots = useTokenWalk(state, reduced)
  const settings = useMemo(() => parseTyphuSettings(room.settings), [room.settings])
  const theme = sceneTheme(settings.scene)
  const builtInfos = useMemo(() => (state ? buildInfos(state, room) : []), [state, room])
  // Rebuilt on every poll; keep the old array while unchanged so the memoised boards skip renders.
  const infosRef = useRef(builtInfos)
  if (infosRef.current !== builtInfos && JSON.stringify(infosRef.current) !== JSON.stringify(builtInfos)) infosRef.current = builtInfos
  const infos = infosRef.current

  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [selected, setSelected] = useState<number | null>(null)
  const [tradeTo, setTradeTo] = useState<string | null>(null)
  const [tradeOpen, setTradeOpen] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(true)
  const myName = me?.username ?? null
  const nameOf = useCallback((u: string) => infos.find((i) => i.player.username === u)?.name ?? u, [infos])

  const act = useCallback(
    async (body: TyphuAction) => {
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
  const send = useCallback((a: TyphuAction) => void act(a), [act])
  const onSelect = useCallback((sq: number) => setSelected((cur) => (cur === sq ? null : sq)), [])

  // Throws and drawn cards seen so far: each increment replays the dice throw / the card flip.
  const [spins, setSpins] = useState(0)
  const [cards, setCards] = useState(0)
  const shownRef = useRef(state)
  useEffect(() => {
    const prev = shownRef.current
    shownRef.current = state
    if (!prev || !state || state.moveCount <= prev.moveCount) return
    const fresh = newEvents(prev.log, state.log)
    if (fresh.some((e) => e.type === 'roll')) setSpins((n) => n + 1)
    if (fresh.some((e) => e.type === 'card')) setCards((n) => n + 1)
    const cue = cueFor(fresh)
    if (cue) playSfx(cue)
  }, [state])
  // A soft tick on every square a token hops through.
  const hopKey = Object.entries(spots)
    .map(([u, s]) => `${u}:${s.square}`)
    .join()
  const hopRef = useRef(hopKey)
  useEffect(() => {
    if (hopRef.current !== hopKey && Object.values(spots).some((s) => s.ms > 0 && !s.jump)) playSfx('move')
    hopRef.current = hopKey
  }, [hopKey, spots])

  const me_ = state?.players.find((p) => p.username === myName)
  const myTurn = !!state && !!me_ && state.players[state.turn]?.username === myName && !me_.bankrupt
  const canTrade = myTurn && !animating && (state?.phase === 'roll' || state?.phase === 'done')
  // The player answering an offer may haggle with a counter-offer.
  const canCounter = !!state && !animating && state.phase === 'trade' && state.trade?.to === myName
  const [counterOpen, setCounterOpen] = useState(false)
  const wasMyTurn = useRef(false)
  useEffect(() => {
    if (myTurn && !wasMyTurn.current) playSfx('turn')
    wasMyTurn.current = myTurn
  }, [myTurn])
  // Buttons wait while the board is still animating the newest actions.
  const locked = busy || animating
  const openTrade = useCallback((to: string | null) => {
    setTradeTo(to)
    setTradeOpen(true)
  }, [])

  if (!state) {
    return (
      <div className="grid h-full place-items-center">
        <Spinner size={32} label="Đang tải trận…" />
      </div>
    )
  }

  const board2d = (
    <Board2D state={state} infos={infos} spots={spots} selected={selected} onSelect={onSelect} center={<BoardCenter state={state} settings={settings} nameOf={nameOf} spins={spins} cards={cards} />} />
  )
  const lastEvent = state.log[state.log.length - 1]

  return (
    <div className="relative h-full w-full overflow-hidden text-paper-50" style={{ background: SCENE_PAGE_BG[theme] }}>
      <LudoStyles />
      <TyphuStyles />
      {view !== '3d' && <Ambient reduced={reduced} />}
      <header className="absolute inset-x-0 top-0 z-20 flex h-11 items-center gap-3 px-3 sm:px-4">
        <span aria-hidden="true" className="text-xl">🏦</span>
        <span className="hidden whitespace-nowrap font-display text-lg font-bold sm:inline">Cờ tỷ phú</span>
        <div className={MATCH_HEADER_TOOLS}>
          <ViewToggle />
          {toolbar}
          <Tooltip text={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}>
            <button type="button" className={HEADER_BTN} aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'} aria-pressed={muted} onClick={toggleMuted}>
              <SpeakerIcon muted={muted} />
            </button>
          </Tooltip>
          <button type="button" className={HEADER_BTN} aria-pressed={logOpen} aria-label="Diễn biến" onClick={() => setLogOpen(true)}>
            <LogIcon /> <span className="hidden sm:inline">Diễn biến</span>
          </button>
          <button type="button" className={HEADER_BTN} aria-label="Hướng dẫn chơi" onClick={() => setRulesOpen(true)}>
            <BookIcon /> <span className="hidden sm:inline">Hướng dẫn</span>
          </button>
        </div>
      </header>

      <div className={cx('absolute inset-x-0 bottom-0 top-11 flex', wide ? 'flex-row' : 'flex-col')}>
        <div className="relative min-h-0 min-w-0 flex-1">
          {view === '3d' ? (
            <div className="absolute inset-0">
              <Suspense fallback={<div className="grid h-full place-items-center"><Spinner size={32} label="Đang tải bàn cờ 3D…" /></div>}>
                <LazyBoard3D
                  theme={theme}
                  state={state}
                  infos={infos}
                  spots={spots}
                  selected={selected}
                  onSelect={onSelect}
                  reducedMotion={reduced}
                  spins={spins}
                  cards={cards}
                  fallback={<div className="grid h-full place-items-center p-2">{board2d}</div>}
                />
              </Suspense>
            </div>
          ) : (
            <div className="grid h-full place-items-center p-2">{board2d}</div>
          )}
        </div>

        <aside className={cx('flex shrink-0 flex-col gap-2 overflow-y-auto p-2', wide ? 'w-[23rem]' : 'max-h-[46%]')} aria-label="Bảng điều khiển">
          <ActionBox state={state} settings={settings} infos={infos} me={myName} busy={locked} now={now} act={send} onTrade={() => openTrade(null)} onCounter={() => setCounterOpen(true)} />
          {selected !== null && <SquareCard state={state} square={selected} infos={infos} me={myName} busy={locked} act={send} onClose={() => setSelected(null)} />}
          {view === '3d' && state.lastCard && (
            <section key={cards} className={cx(PANEL, 'typhu-card-in')}>
              <p className="text-sm">{describeEvent({ type: 'card', user: state.lastCard.user, deck: state.lastCard.deck, card: state.lastCard.card }, nameOf)}</p>
            </section>
          )}
          <section className={PANEL}>
            <PlayersList state={state} infos={infos} me={myName} onTrade={canTrade ? (to) => openTrade(to) : undefined} onSelect={setSelected} />
          </section>
          {lastEvent && (
            <p className="px-1 text-xs text-paper-300" aria-live="polite">
              {describeEvent(lastEvent, nameOf)}
            </p>
          )}
        </aside>
      </div>

      <TyphuFx state={state} infos={infos} me={myName} reduced={reduced} nameOf={nameOf} />
      {myName && (
        <>
          <TradeDialog open={tradeOpen && canTrade} onClose={() => setTradeOpen(false)} state={state} infos={infos} me={myName} initialTo={tradeTo} busy={busy} act={send} />
          <TradeDialog
            open={counterOpen && canCounter}
            onClose={() => setCounterOpen(false)}
            state={state}
            infos={infos}
            me={myName}
            initialTo={null}
            counter={state.trade}
            busy={busy}
            act={send}
          />
        </>
      )}
      <LogDialog open={logOpen} onClose={() => setLogOpen(false)} state={state} nameOf={nameOf} />
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} settings={settings} />
      <ResultsDialog open={resultsOpen} onClose={() => setResultsOpen(false)} state={state} infos={infos} me={myName} />
    </div>
  )
}

