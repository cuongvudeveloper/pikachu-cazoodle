// Olympia match view: the 3D stage (contestants on podiums in front of the room's backdrop) with an
// HTML HUD on top: round banner, scoreboard, the VCNV obstacle, the question card with its timer
// and whatever the viewer can do right now (type an answer, buzz, pick a row or a Về đích pack).
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type FormEvent, type ReactNode } from 'react'
import { GRACE_MS, KD1_QUESTIONS, KD2_QUESTIONS, MAX_ANSWER_LENGTH, PICK_MS, rankOlympia, VCNV_CENTER, VD_30_EXTRA_MS, VD_PACK_SIZE } from '../../../shared/games/olympia/engine'
import { olympiaMeta } from '../../../shared/games/olympia/meta'
import { parseOlympiaSettings } from '../../../shared/games/olympia/settings'
import type { OlympiaAction, OlympiaState } from '../../../shared/games/olympia/types'
import { api } from '../../lib/api'
import { useServerClock } from '../../lib/clock'
import { cx } from '../../lib/cx'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { Button, Modal, Spinner, Tooltip, useToast } from '../../ui'
import { BookIcon, SpeakerIcon } from '../ludo/icons'
import { SCENE_PAGE_BG, sceneTheme } from '../ludo/scenes'
import { playSfx, useMuted } from '../ludo/sound'
import { webglAvailable } from '../ludo/three'
import type { MatchProps } from '../types'
import { buildContestants, readOlympiaState, ROUND_PARTS, ROUND_TITLES, signed, subjectLabel, type Contestant } from './contestants'
import { MATCH_HEADER_TOOLS } from '../matchHeader'

const LazyStage3D = lazy(() => import('./Stage3D'))
const REFRESH_RETRY_MS = 1000

/** A failed 3D stage (WebGL error, chunk load) falls back to the flat podiums. */
class StageBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('3D stage failed', error, info.componentStack)
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

const TYPING = /^(INPUT|TEXTAREA|SELECT)$/
const HEADER_BTN =
  'inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0b2350]/90 px-2.5 text-sm font-semibold text-paper-50 transition hover:bg-[#163a7a] aria-pressed:ring-2 aria-pressed:ring-brass-400'
const PANEL = 'rounded-2xl border border-[#3a6fc4]/50 bg-[#061a3d]/88 shadow-2xl'

/** Keeps the newest state by `seq`: a slow poll never rolls the match back. */
function useFreshest(incoming: OlympiaState | null): OlympiaState | null {
  const [latest, setLatest] = useState<OlympiaState | null>(incoming)
  if (incoming && incoming !== latest && (!latest || incoming.seq > latest.seq)) setLatest(incoming)
  return incoming ? latest : null
}

/** Re-renders every `ms` while mounted. */
function useTicker(ms: number): void {
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), ms)
    return () => clearInterval(id)
  }, [ms])
}

function questionLabel(state: OlympiaState, onStage: Contestant | undefined): string {
  const q = state.question
  switch (state.round) {
    case 'KD1':
      return `Câu ${state.index + 1}/${KD1_QUESTIONS}${onStage ? ` · ${onStage.name}` : ''}`
    case 'KD2':
      return `Câu ${state.index + 1}/${KD2_QUESTIONS} · Bấm chuông`
    case 'VCNV':
      return q?.row === VCNV_CENTER ? 'Ô trung tâm' : `Hàng ngang ${q?.row ?? ''}`
    case 'VD':
      return `Câu ${state.index + 1}/${VD_PACK_SIZE}${onStage ? ` · ${onStage.name}` : ''}${q?.value ? ` · ${q.value} điểm` : ''}`
  }
}

// --- pieces ----------------------------------------------------------------------------------

function TimerBar({ deadline, total, now }: { deadline: number; total: number; now: number }) {
  const left = Math.max(0, deadline - now)
  const frac = total > 0 ? Math.min(1, left / total) : 0
  const secs = Math.ceil(left / 1000)
  return (
    <div className="flex items-center gap-3" role="timer" aria-label={`Còn ${secs} giây`}>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#0b2350]">
        <div className={cx('h-full rounded-full transition-[width] duration-200 ease-linear', frac < 0.25 ? 'bg-lacquer-500' : 'bg-brass-400')} style={{ width: `${frac * 100}%` }} />
      </div>
      <span aria-hidden="true" className={cx('w-8 text-right font-mono text-lg font-bold tabular-nums', frac < 0.25 ? 'text-lacquer-400' : 'text-brass-300')}>{secs}</span>
    </div>
  )
}

function Scoreboard({ contestants, active }: { contestants: Contestant[]; active: number | null }) {
  return (
    <ol aria-label="Bảng điểm" className="flex flex-wrap justify-center gap-2">
      {contestants.map((c) => (
        <li
          key={c.player.username}
          className={cx(
            'flex items-center gap-2 rounded-full border bg-[#061a3d]/85 py-1 pl-1 pr-3 text-sm shadow',
            active === c.idx ? 'border-brass-400 ring-2 ring-brass-400/60' : 'border-[#3a6fc4]/50',
            c.player.eliminated && 'opacity-50',
          )}
        >
          <span className="grid size-7 place-items-center rounded-full text-[11px] font-bold" style={{ backgroundColor: c.color, color: '#fff' }}>
            {c.badge}
          </span>
          <span className="max-w-[9rem] truncate font-semibold text-paper-50">{c.name}</span>
          <span className="font-mono text-base font-bold text-brass-300 tabular-nums">{c.player.score}</span>
          {c.player.eliminated && <span className="text-xs text-lacquer-400">Rời trận</span>}
        </li>
      ))}
    </ol>
  )
}

function Podiums2D({ contestants, active }: { contestants: Contestant[]; active: number | null }) {
  return (
    <div className="flex h-full items-end justify-center gap-4 pb-[46vh] sm:gap-8" aria-hidden="true">
      {contestants.map((c) => (
        <div key={c.player.username} className={cx('flex flex-col items-center gap-2 transition', active === c.idx && '-translate-y-2')}>
          <span className={cx('grid size-20 place-items-center rounded-full text-2xl font-bold text-white shadow-lg ring-4', active === c.idx ? 'ring-brass-400' : 'ring-transparent')} style={{ backgroundColor: c.color }}>
            {c.badge}
          </span>
          <span className="rounded-lg bg-[#0b2350] px-4 py-2 text-center">
            <span className="block max-w-[8rem] truncate text-sm font-semibold text-paper-50">{c.name}</span>
            <span className="block font-mono text-2xl font-bold text-brass-300">{c.player.score}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

function Obstacle({ state, canPick, busy, onPick }: { state: OlympiaState; canPick: boolean; busy: boolean; onPick: (row: number) => void }) {
  const current = state.question?.row
  return (
    <div className={cx(PANEL, 'w-full p-3')} role="group" aria-label="Chướng ngại vật">
      <ul className="space-y-1.5">
        {state.rows.map((r) => {
          const letters = r.answer ? [...r.answer.normalize('NFC').replace(/\s+/g, '').toUpperCase()] : []
          const pickable = canPick && r.status === 'hidden' && r.row !== VCNV_CENTER
          return (
            <li key={r.row} className="flex items-center gap-2">
              <span className={cx('w-20 shrink-0 text-xs font-semibold', current === r.row ? 'text-brass-300' : 'text-paper-300')}>{r.row === VCNV_CENTER ? 'Ô trung tâm' : `Hàng ${r.row}`}</span>
              <span className="flex flex-wrap gap-1">
                {Array.from({ length: r.letters }, (_, i) => (
                  <span
                    key={i}
                    className={cx(
                      'grid size-6 place-items-center rounded text-xs font-bold sm:size-7 sm:text-sm',
                      r.status === 'open' && 'bg-brass-400 text-ink-950',
                      r.status === 'closed' && 'bg-lacquer-600/80 text-paper-50',
                      r.status === 'hidden' && (current === r.row ? 'bg-[#2c62c0] ring-2 ring-brass-400' : 'bg-[#163a7a]'),
                    )}
                  >
                    {r.status !== 'hidden' ? letters[i] ?? '' : ''}
                  </span>
                ))}
              </span>
              {pickable && (
                <Button size="sm" variant="accent" className="ml-auto" disabled={busy} onClick={() => onPick(r.row)}>
                  Chọn
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function PackPicker({ busy, onConfirm }: { busy: boolean; onConfirm: (values: number[], star: number | null) => void }) {
  const [values, setValues] = useState<number[]>(() => Array.from({ length: VD_PACK_SIZE }, () => 20))
  const [star, setStar] = useState<number | null>(null)
  return (
    <div className="space-y-3">
      <p className="text-sm text-paper-200">Chọn gói 3 câu hỏi và câu đặt Ngôi sao hy vọng (đúng gấp đôi, sai bị trừ điểm câu đó).</p>
      <div className="grid grid-cols-3 gap-2">
        {values.map((v, i) => (
          <div key={i} className="rounded-xl bg-[#0b2350] p-2 text-center">
            <p className="text-xs text-paper-300">Câu {i + 1}</p>
            <div className="mt-1 flex justify-center gap-1" role="radiogroup" aria-label={`Điểm câu ${i + 1}`}>
              {[20, 30].map((pts) => (
                <button
                  key={pts}
                  type="button"
                  role="radio"
                  aria-checked={v === pts}
                  className={cx('rounded-lg px-3 py-1 font-mono font-bold', v === pts ? 'bg-brass-400 text-ink-950' : 'bg-[#163a7a] text-paper-100')}
                  onClick={() => setValues((xs) => xs.map((x, j) => (j === i ? pts : x)))}
                >
                  {pts}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-pressed={star === i}
              className={cx('mt-2 w-full rounded-lg px-2 py-1 text-xs font-semibold', star === i ? 'bg-brass-400 text-ink-950' : 'bg-[#163a7a] text-paper-200')}
              onClick={() => setStar((s) => (s === i ? null : i))}
            >
              ★ Ngôi sao
            </button>
          </div>
        ))}
      </div>
      <Button variant="accent" className="w-full" loading={busy} onClick={() => onConfirm(values, star)}>
        Xác nhận gói câu hỏi
      </Button>
    </div>
  )
}

/** Keyed by question and phase, so a new question (or the floor passing to me) starts empty. */
function AnswerForm({ busy, submitted, onSubmit }: { busy: boolean; submitted: boolean; onSubmit: (text: string) => void }) {
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  // Take focus, unless the player is typing elsewhere (the chat box).
  useEffect(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el || el === document.body || !(TYPING.test(el.tagName) || el.isContentEditable)) input.current?.focus()
  }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) onSubmit(text.trim())
  }
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        ref={input}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX_ANSWER_LENGTH}
        autoComplete="off"
        aria-label="Đáp án của bạn"
        placeholder="Gõ đáp án rồi nhấn Enter"
        className="min-w-0 flex-1 rounded-xl border border-[#3a6fc4] bg-[#020c22] px-3 py-2.5 text-base text-paper-50 placeholder:text-paper-400 focus:border-brass-400 focus:outline-none"
      />
      <Button type="submit" variant="accent" loading={busy} disabled={!text.trim()}>
        {submitted ? 'Sửa' : 'Trả lời'}
      </Button>
    </form>
  )
}

function Reveal({ state, nameOf }: { state: OlympiaState; nameOf: (u: string) => string }) {
  return (
    <div className="space-y-2">
      <p className="text-lg">
        <span className="text-paper-300">Đáp án: </span>
        <span className="font-bold text-brass-300">{state.answer ?? '—'}</span>
      </p>
      {state.attempts.length === 0 ? (
        <p className="text-sm text-paper-300">Không ai trả lời.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {state.attempts.map((a, i) => (
            <li key={i} className="flex items-center gap-2">
              <span aria-hidden="true" className={a.correct ? 'text-jade-400' : 'text-lacquer-400'}>
                {a.correct ? '✔' : '✘'}
              </span>
              <span className="font-semibold text-paper-50">{nameOf(a.username)}</span>
              <span className="min-w-0 flex-1 truncate text-paper-300">{a.text ? `“${a.text}”` : 'không trả lời'}</span>
              <span className={cx('font-mono font-bold', a.delta > 0 ? 'text-jade-400' : a.delta < 0 ? 'text-lacquer-400' : 'text-paper-400')}>{signed(a.delta)}</span>
              {a.stolen ? <span className="text-xs text-paper-400">(lấy từ {nameOf(state.players[state.turn]?.username ?? '')})</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ResultsDialog({ open, onClose, state, contestants, myUsername }: { open: boolean; onClose: () => void; state: OlympiaState; contestants: Contestant[]; myUsername: string | null }) {
  const ranking = rankOlympia(state)
  const top = contestants.find((c) => c.player.username === ranking[0]?.username)
  return (
    <Modal
      open={open && state.phase === 'over'}
      onClose={onClose}
      title="Kết quả"
      description={top ? (top.player.username === myUsername ? 'Bạn đã lên đỉnh Olympia!' : `${top.name} lên đỉnh Olympia!`) : 'Trận đã kết thúc.'}
      footer={<Button variant="secondary" onClick={onClose}>Xem sân khấu</Button>}
    >
      <table aria-label="Xếp hạng" className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-paper-400">
          <tr>
            <th className="py-1.5 pr-2">Hạng</th>
            <th className="py-1.5">Thí sinh</th>
            <th className="py-1.5 text-right">Điểm</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700">
          {ranking.map((row) => {
            const c = contestants.find((x) => x.player.username === row.username)
            return (
              <tr key={row.username}>
                <td className="py-2.5 pr-2 font-display text-lg font-bold text-brass-300">#{row.placement}</td>
                <td className="py-2.5">
                  <span className="font-semibold text-paper-50">{c?.name ?? row.username}</span>
                  {row.username === myUsername && <span className="ml-1 text-xs text-paper-400">(Bạn)</span>}
                  {row.eliminated && <span className="ml-2 text-xs font-semibold text-lacquer-400">Rời trận</span>}
                </td>
                <td className="py-2.5 text-right text-base font-bold text-paper-50">{row.score}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Modal>
  )
}

function RulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Luật chơi Đường lên đỉnh Olympia" size="lg">
      <ul className="list-disc space-y-2 pl-5 text-sm text-paper-200">
        {olympiaMeta.rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </Modal>
  )
}

// --- match -----------------------------------------------------------------------------------

export default function OlympiaMatch({ room, serverNow, me, refresh, onRoomUpdate, toolbar }: MatchProps) {
  const toast = useToast()
  const clock = useServerClock(serverNow)
  useTicker(250)
  const now = clock()
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [muted, toggleMuted] = useMuted()
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(true)
  const [use3d] = useState(webglAvailable)

  const state = useFreshest(readOlympiaState(room))
  const settings = useMemo(() => parseOlympiaSettings(room.settings), [room.settings])
  const theme = sceneTheme(settings.scene)
  const contestants = useMemo(() => (state ? buildContestants(state, room) : []), [state, room])
  const nameOf = useCallback((u: string) => contestants.find((c) => c.player.username === u)?.name ?? u, [contestants])

  const myIdx = contestants.findIndex((c) => c.player.username === me?.username && !c.player.eliminated)
  const isMe = (u: string | null | undefined) => !!u && u === me?.username
  const onStage = state ? contestants[state.turn] : undefined
  const phase = state?.phase
  const round = state?.round
  const hasQ = !!state?.question

  const canAnswer =
    !!state && myIdx >= 0 && hasQ &&
    ((phase === 'ask' && (round === 'VCNV' || myIdx === state.turn)) || (phase === 'answer' && isMe(state.buzzer)))
  const canBuzz = !!state && myIdx >= 0 && hasQ && phase === 'buzz' && !(round === 'VD' && myIdx === state.turn)
  const canPickRow = !!state && round === 'VCNV' && phase === 'pick' && myIdx === state.turn && state.rows.length > 0
  const canPack = !!state && round === 'VD' && phase === 'pick' && myIdx === state.turn
  const submitted = !!state && !!me && state.submitted.includes(me.username)

  const active = useMemo(() => {
    if (!state || state.phase === 'over' || state.phase === 'intro') return null
    if (state.phase === 'answer') {
      const i = contestants.findIndex((c) => c.player.username === state.buzzer)
      return i >= 0 ? i : null
    }
    if (state.round === 'KD2' || (state.round === 'VCNV' && state.phase !== 'pick') || state.phase === 'buzz') return null
    return state.turn
  }, [state, contestants])

  const verdicts = useMemo(() => {
    const out: Array<boolean | undefined> = contestants.map(() => undefined)
    if (state?.phase === 'reveal') {
      for (const a of state.attempts) {
        const i = contestants.findIndex((c) => c.player.username === a.username)
        if (i >= 0 && (a.text || state.round !== 'VCNV')) out[i] = a.correct
      }
    }
    return out
  }, [state, contestants])

  const podiums = useMemo(
    () => contestants.map((c) => ({ name: c.name, badge: c.badge, color: c.color, characterId: c.characterId, score: c.player.score, eliminated: c.player.eliminated })),
    [contestants],
  )
  // Keep the same arrays while their content is unchanged so the memoised stage skips re-rendering.
  const podiumsRef = useRef(podiums)
  if (JSON.stringify(podiumsRef.current) !== JSON.stringify(podiums)) podiumsRef.current = podiums
  const verdictsRef = useRef(verdicts)
  if (JSON.stringify(verdictsRef.current) !== JSON.stringify(verdicts)) verdictsRef.current = verdicts

  const act = useCallback(
    async (body: OlympiaAction) => {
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
  const buzz = useCallback(() => void act({ type: 'buzz' }), [act])

  // The server moves the match on lazily: ask for the next state as soon as a phase has run out.
  // Retried every second while the server has not moved on (clock skew, a slow draw).
  const refreshedAt = useRef({ seq: -1, at: 0 })
  useEffect(() => {
    if (!state || state.phase === 'over') return
    const last = refreshedAt.current
    if (now > state.deadline + GRACE_MS + 150 && (last.seq !== state.seq || now - last.at >= REFRESH_RETRY_MS)) {
      refreshedAt.current = { seq: state.seq, at: now }
      void refresh().catch(() => undefined)
    }
  })

  // Sound cues: a buzz, a reveal, and the floor passing to me.
  const seenPhase = useRef<string>('')
  useEffect(() => {
    if (!state) return
    const key = `${state.seq}|${state.phase}`
    if (seenPhase.current && seenPhase.current !== key) {
      if (state.phase === 'answer') playSfx('roll')
      else if (state.phase === 'reveal') playSfx(state.attempts.some((a) => a.correct) ? 'finish' : 'kick')
    }
    seenPhase.current = key
  }, [state])
  const myMove = canAnswer || canPickRow || canPack
  const wasMyMove = useRef(false)
  useEffect(() => {
    if (myMove && !wasMyMove.current) playSfx('turn')
    wasMyMove.current = myMove
  }, [myMove])

  // Keyboard: Space buzzes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented || e.key !== ' ' || !canBuzz || busy) return
      const target = e.target as HTMLElement | null
      if (target && (TYPING.test(target.tagName) || target.isContentEditable || target.closest('[role="dialog"]'))) return
      e.preventDefault()
      buzz()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canBuzz, busy, buzz])

  if (!state) {
    return (
      <div className="grid h-full place-items-center">
        <Spinner size={32} label="Đang tải trận…" />
      </div>
    )
  }

  const q = state.question
  const phaseTotal =
    state.phase === 'buzz'
      ? settings.buzzSeconds * 1000
      : state.phase === 'ask' || state.phase === 'answer'
        ? settings.answerSeconds * 1000 + (state.round === 'VD' && state.phase === 'ask' && q?.value === 30 ? VD_30_EXTRA_MS : 0)
        : PICK_MS
  const buzzerName = state.buzzer ? nameOf(state.buzzer) : ''

  let status = ''
  if (state.phase === 'pick') {
    status = state.round === 'VCNV' ? `${onStage?.name ?? ''} đang chọn hàng ngang…` : `${onStage?.name ?? ''} đang chọn gói câu hỏi Về đích…`
  } else if (state.phase === 'ask') {
    status = state.round === 'VCNV' ? `Mọi thí sinh cùng trả lời · đã gửi ${state.submitted.length}/${contestants.filter((c) => !c.player.eliminated).length}` : `${onStage?.name ?? ''} đang trả lời…`
  } else if (state.phase === 'buzz') {
    status = state.round === 'VD' ? `${onStage?.name ?? ''} chưa trả lời đúng. Các thí sinh khác bấm chuông giành quyền!` : 'Ai bấm chuông trước sẽ được trả lời.'
  } else if (state.phase === 'answer') {
    status = `${buzzerName} giành quyền trả lời…`
  }

  return (
    <div className="relative h-full w-full overflow-hidden text-paper-50" style={{ background: SCENE_PAGE_BG[theme] }}>
      <div className="absolute inset-0">
        {use3d ? (
          <StageBoundary fallback={<Podiums2D contestants={contestants} active={active} />}>
            <Suspense fallback={<div className="grid h-full place-items-center"><Spinner size={32} label="Đang dựng sân khấu…" /></div>}>
              <LazyStage3D theme={theme} podiums={podiumsRef.current} active={active} verdicts={verdictsRef.current} reducedMotion={reduced} />
            </Suspense>
          </StageBoundary>
        ) : (
          <Podiums2D contestants={contestants} active={active} />
        )}
      </div>

      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-11 items-center gap-3 px-3 sm:px-4 [&>*]:pointer-events-auto">
        <span aria-hidden="true" className="text-xl">🏔️</span>
        <span className="hidden whitespace-nowrap font-display text-lg font-bold sm:inline">Đường lên đỉnh Olympia</span>
        <span className="rounded-full bg-brass-400 px-2.5 py-0.5 text-xs font-bold text-ink-950">{state.phase === 'over' ? 'Kết thúc' : ROUND_TITLES[state.round]}</span>
        <div className={MATCH_HEADER_TOOLS}>
          {toolbar}
          <Tooltip text={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}>
            <button type="button" className={HEADER_BTN} aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'} aria-pressed={muted} onClick={toggleMuted}>
              <SpeakerIcon muted={muted} />
            </button>
          </Tooltip>
          <button type="button" className={HEADER_BTN} aria-label="Luật chơi" onClick={() => setRulesOpen(true)}>
            <BookIcon /> <span className="hidden sm:inline">Luật chơi</span>
          </button>
        </div>
      </header>

      <div className="pointer-events-none absolute inset-x-0 top-12 z-10 px-3 [&>*]:pointer-events-auto">
        <Scoreboard contestants={contestants} active={active} />
      </div>

      {state.phase === 'intro' && (
        <div className="absolute inset-0 z-10 grid place-items-center p-4">
          <div className={cx(PANEL, 'max-w-lg p-6 text-center')} role="status">
            <p className="text-sm font-semibold uppercase tracking-widest text-brass-300">Vòng thi</p>
            <h2 className="mt-1 font-display text-3xl font-bold sm:text-4xl">{ROUND_TITLES[state.round]}</h2>
            <p className="mt-3 text-paper-200">{ROUND_PARTS[state.round]}</p>
            <p className="mt-4 font-mono text-brass-300">Bắt đầu sau {Math.max(0, Math.ceil((state.deadline - now) / 1000))} giây</p>
          </div>
        </div>
      )}

      {state.phase !== 'intro' && state.phase !== 'over' && (
        <div className="absolute inset-x-0 bottom-0 z-10 flex max-h-[62%] flex-col items-center gap-2 overflow-y-auto p-3 sm:p-4">
          {state.round === 'VCNV' && state.rows.length > 0 && (
            <div className="w-full max-w-3xl">
              <Obstacle state={state} canPick={canPickRow} busy={busy} onPick={(row) => void act({ type: 'pick', row })} />
            </div>
          )}
          <section className={cx(PANEL, 'w-full max-w-3xl space-y-3 p-4')}>
            {q && (
              <div aria-live="polite">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-paper-300">
                  <span className="text-brass-300">{questionLabel(state, onStage)}</span>
                  <span>{subjectLabel(q.subject)}</span>
                  {q.star && <span className="rounded-full bg-brass-400 px-2 py-0.5 text-ink-950">★ Ngôi sao hy vọng</span>}
                </div>
                <p className="text-base leading-relaxed text-paper-50 sm:text-lg">{q.text}</p>
              </div>
            )}
            {state.phase !== 'reveal' && state.deadline > 0 && <TimerBar deadline={state.deadline} total={phaseTotal} now={now} />}
            {state.phase === 'reveal' ? (
              <Reveal state={state} nameOf={nameOf} />
            ) : canPack ? (
              <PackPicker busy={busy} onConfirm={(values, star) => void act({ type: 'pack', values, star })} />
            ) : canAnswer ? (
              <>
                {state.phase === 'answer' && <p className="text-sm font-semibold text-jade-400">Bạn đã giành quyền trả lời!</p>}
                {submitted && <p className="text-sm text-paper-300">Đã gửi đáp án, bạn có thể sửa đến khi hết giờ.</p>}
                <AnswerForm key={`${q?.id ?? ''}|${state.phase}`} busy={busy} submitted={submitted} onSubmit={(text) => void act({ type: 'answer', text })} />
              </>
            ) : canBuzz ? (
              <>
                <p className="text-sm text-paper-200">{status}</p>
                <Button variant="accent" size="lg" className="w-full text-lg" loading={busy} onClick={buzz}>
                  🔔 Bấm chuông <span className="hidden text-sm font-normal opacity-80 sm:inline">(phím Space)</span>
                </Button>
              </>
            ) : canPickRow ? (
              <p className="text-sm font-semibold text-jade-400">Đến lượt bạn chọn một hàng ngang trên chướng ngại vật.</p>
            ) : (
              <p className="text-sm text-paper-200">{status}</p>
            )}
          </section>
        </div>
      )}

      {state.phase === 'over' && !resultsOpen && (
        <div className="absolute inset-x-0 bottom-4 z-10 flex justify-center">
          <Button variant="accent" onClick={() => setResultsOpen(true)}>Xem kết quả</Button>
        </div>
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <ResultsDialog open={resultsOpen} onClose={() => setResultsOpen(false)} state={state} contestants={contestants} myUsername={me?.username ?? null} />
    </div>
  )
}
