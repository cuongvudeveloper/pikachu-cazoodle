// HUD of the Cờ tỷ phú match: players, the action box for the current phase and the details of
// the selected square with its management buttons. Every button sends one intent; the server
// re-checks everything.
import { useEffect, useState, type ReactNode } from 'react'
import { BOARD, GROUP_COLORS, GROUP_NAMES, JAIL_FINE, STATION_RENT, isBuyable, mortgageValue, unmortgageCost } from '../../../shared/games/typhu/board'
import { DECK_NAMES } from '../../../shared/games/typhu/cards'
import { actorOf, canBuild, canMortgage, canSell, canUnmortgage, netWorth, ownedBy, ownsGroup, rentFor } from '../../../shared/games/typhu/engine'
import type { TyphuAction, TyphuSettings, TyphuState } from '../../../shared/games/typhu/types'
import { cx } from '../../lib/cx'
import { Button } from '../../ui'
import { useSecondsLeft } from '../../ui/Countdown'
import { Dice } from '../ludo/Dice'
import { cardText, money, rollRisk, setOf, squareName, textOn, type PlayerInfo } from './model'

export const PANEL = 'rounded-2xl border border-[#2f8f5f]/50 bg-[#062a1c]/90 p-3 shadow-2xl'

/** Centre of the 2D board: the tumbling dice, the latest card (flips in) and the pot. */
export function BoardCenter({ state, settings, nameOf, spins, cards }: { state: TyphuState; settings: TyphuSettings; nameOf: (u: string) => string; spins: number; cards: number }) {
  return (
    <div className="flex max-w-[80%] flex-col items-center gap-[1.8cqmin] text-center text-[#0f3d2a]">
      <span className="font-display text-[4cqmin] font-black tracking-wide text-[#c0392b] [text-shadow:2px_2px_0_rgba(15,61,42,0.25)]">CỜ TỶ PHÚ</span>
      <div className="flex gap-3" role="group" aria-label={state.dice ? `Xúc xắc ${state.dice[0]} và ${state.dice[1]}` : 'Xúc xắc chưa gieo'}>
        <Dice value={state.dice?.[0] ?? null} spins={spins} />
        <Dice value={state.dice?.[1] ?? null} spins={spins} second />
      </div>
      {state.lastCard && (
        <div key={cards} className="typhu-card-in rounded-lg border-2 border-[#0f3d2a]/40 bg-white/85 px-[2cqmin] py-[1.2cqmin] text-[2.1cqmin] shadow-lg">
          <p className="font-bold" style={{ color: state.lastCard.deck === 'chance' ? '#b85d0f' : '#1f5fbf' }}>
            {DECK_NAMES[state.lastCard.deck]} · {nameOf(state.lastCard.user)}
          </p>
          <p>{cardText(state.lastCard.deck, state.lastCard.card)}</p>
        </div>
      )}
      {settings.freeParking && <p className="text-[1.9cqmin] font-semibold">Hũ Bãi đỗ xe: {money(state.pot)}</p>}
      <p className="text-[1.6cqmin] text-[#2b4a39]">
        Ngân hàng còn {state.housesLeft} nhà · {state.hotelsLeft} khách sạn
      </p>
    </div>
  )
}

/** A player's cash; each change floats up as "+$200" / "-$50" beside it. */
function Cash({ cash }: { cash: number }) {
  const [prev, setPrev] = useState(cash)
  const [floats, setFloats] = useState<{ id: number; delta: number }[]>([])
  // Adjusted during render from the previous value, so each change floats exactly once.
  if (prev !== cash) {
    setPrev(cash)
    setFloats((cur) => [...cur.slice(-2), { id: (cur[cur.length - 1]?.id ?? 0) + 1, delta: cash - prev }])
  }
  // Each float leaves when its animation is over.
  const oldest = floats[0]?.id
  useEffect(() => {
    if (oldest === undefined) return
    const t = setTimeout(() => setFloats((cur) => cur.filter((f) => f.id !== oldest)), 1700)
    return () => clearTimeout(t)
  }, [oldest])
  return (
    <span className="relative">
      <span key={cash} className="typhu-cash-flash rounded px-0.5 font-mono text-sm font-bold text-brass-300">
        {money(cash)}
      </span>
      {floats.map((f) => (
        <span key={f.id} aria-hidden="true" className="typhu-cash-float" style={{ color: f.delta > 0 ? '#7ee2a8' : '#ff8a9b' }}>
          {f.delta > 0 ? '+' : '−'}
          {money(Math.abs(f.delta))}
        </span>
      ))}
    </span>
  )
}

/** Owners of every square in the same set (colour group, stations or utilities) as `square`. */
function SetOwners({ state, square, infos, me }: { state: TyphuState; square: number; infos: PlayerInfo[]; me: string | null }) {
  const set = setOf(square)
  if (set.length < 2) return null
  const sq = BOARD[square]
  const label = sq.kind === 'lot' ? `Bộ ${GROUP_NAMES[sq.group]}` : sq.kind === 'station' ? 'Các ga' : 'Các công ty'
  return (
    <div className="text-xs">
      <p className="text-paper-300">{label}:</p>
      <ul className="mt-0.5 space-y-0.5">
        {set.map((s) => {
          const owner = state.deeds[s]?.owner
          const info = owner ? infos.find((i) => i.player.username === owner) : undefined
          return (
            <li key={s} className={cx('flex justify-between gap-2', s === square && 'font-semibold')}>
              <span>{squareName(s)}</span>
              {info ? <span style={{ color: info.color }}>{owner === me ? 'Bạn' : info.name}</span> : <span className="text-paper-400">chưa có chủ</span>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Small coloured chips for the properties a player owns; ★ marks a full colour group. */
function OwnedChips({ state, username, onSelect }: { state: TyphuState; username: string; onSelect?: (square: number) => void }) {
  const owned = ownedBy(state, username)
  if (owned.length === 0) return null
  return (
    <span className="mt-1 flex flex-wrap gap-0.5" aria-label="Tài sản đang sở hữu">
      {owned.map((s) => {
        const sq = BOARD[s]
        const deed = state.deeds[s]!
        const color = sq.kind === 'lot' ? GROUP_COLORS[sq.group] : sq.kind === 'station' ? '#3b3b3b' : '#8a9aa6'
        const full = sq.kind === 'lot' && ownsGroup(state, s, username)
        const mark = deed.houses === 5 ? 'K' : deed.houses > 0 ? String(deed.houses) : full ? '★' : sq.kind === 'station' ? '🚆' : sq.kind === 'utility' ? '⚡' : ''
        const label = `${sq.name}${deed.mortgaged ? ' (đang cầm cố)' : ''}${deed.houses === 5 ? ', khách sạn' : deed.houses > 0 ? `, ${deed.houses} nhà` : ''}${full ? ', đủ bộ' : ''}`
        return (
          <button
            key={s}
            type="button"
            title={label}
            aria-label={label}
            onClick={() => onSelect?.(s)}
            className={cx('grid h-4 min-w-4 place-items-center rounded-sm px-0.5 text-[9px] font-bold leading-none ring-1 ring-black/30', deed.mortgaged && 'opacity-35')}
            style={{ background: color, color: textOn(color) }}
          >
            {mark}
          </button>
        )
      })}
    </span>
  )
}

export function PlayersList({
  state,
  infos,
  me,
  onTrade,
  onSelect,
}: {
  state: TyphuState
  infos: PlayerInfo[]
  me: string | null
  onTrade?: (to: string) => void
  onSelect?: (square: number) => void
}) {
  return (
    <ul className="space-y-1.5" aria-label="Người chơi">
      {infos.map((info) => {
        const p = info.player
        const turn = state.phase !== 'over' && state.turn === info.idx
        return (
          <li key={p.username} className={cx('flex items-center gap-2 rounded-xl px-2 py-1.5', turn ? 'bg-[#1f9d55]/30 ring-1 ring-brass-400' : 'bg-white/5', p.bankrupt && 'opacity-50')}>
            <span className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold" style={{ background: info.color, color: textOn(info.color) }}>
              {info.badge}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {info.name}
                {p.username === me && <span className="ml-1 text-xs font-normal text-paper-400">(Bạn)</span>}
              </span>
              <span className="block text-xs text-paper-300">
                {p.bankrupt ? 'Phá sản' : `Tài sản ${money(netWorth(state, p.username))}`}
                {p.inJail && ' · Trong tù'}
                {p.jailCards.length > 0 && ` · ${p.jailCards.length} thẻ ra tù`}
                {!p.bankrupt && ` · ở ${squareName(p.position)}`}
              </span>
              <OwnedChips state={state} username={p.username} onSelect={onSelect} />
            </span>
            <Cash cash={p.cash} />
            {onTrade && me && p.username !== me && !p.bankrupt && (
              <button type="button" className="rounded-full bg-white/10 px-2 py-1 text-xs font-semibold hover:bg-white/20" onClick={() => onTrade(p.username)} aria-label={`Trao đổi với ${info.name}`}>
                ⇄
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

interface ActionBoxProps {
  state: TyphuState
  settings: TyphuSettings
  infos: PlayerInfo[]
  me: string | null
  busy: boolean
  now: () => number
  act: (a: TyphuAction) => void
  onTrade: () => void
  /** Opens the trade dialog to answer the pending offer with other terms. */
  onCounter: () => void
}

export function ActionBox({ state, settings, infos, me, busy, now, act, onTrade, onCounter }: ActionBoxProps) {
  const seconds = useSecondsLeft(state.deadline, now)
  const [bid, setBid] = useState('')
  const nameOf = (u: string | null) => (u === null ? 'Ngân hàng' : (infos.find((i) => i.player.username === u)?.name ?? u))
  const actor = actorOf(state)
  const mine = actor !== null && actor === me
  const myPlayer = infos.find((i) => i.player.username === me)?.player
  const cur = state.players[state.turn]
  const myTurn = !!me && cur?.username === me
  const risk = myTurn && me && state.phase === 'roll' ? rollRisk(state, me) : null

  let title = ''
  let body: ReactNode = null
  if (state.phase === 'over') {
    title = state.winner ? `${nameOf(state.winner)} là tỷ phú!` : 'Trận đã kết thúc'
  } else if (state.phase === 'roll') {
    title = myTurn ? 'Đến lượt bạn' : `Lượt của ${nameOf(cur.username)}`
    if (myTurn && myPlayer) {
      body = myPlayer.inJail ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => act({ type: 'roll' })}>
            Gieo tìm đôi ({3 - myPlayer.jailRolls} lần)
          </Button>
          <Button size="sm" variant="secondary" disabled={busy || myPlayer.cash < JAIL_FINE} onClick={() => act({ type: 'payJail' })}>
            Nộp phạt {money(JAIL_FINE)}
          </Button>
          {myPlayer.jailCards.length > 0 && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => act({ type: 'useJailCard' })}>
              Dùng thẻ ra tù
            </Button>
          )}
          <Button size="sm" variant="ghost" disabled={busy} onClick={onTrade}>
            Trao đổi
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => act({ type: 'roll' })} data-autofocus>
              🎲 Gieo xúc xắc{state.doubles > 0 ? ' (đổ đôi, gieo tiếp)' : ''}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={onTrade}>
              Trao đổi
            </Button>
          </div>
          {risk && (
            <p className="text-xs text-paper-300">
              {risk.chance > 0 ? (
                <>
                  Lần gieo này có {Math.round(risk.chance)}% rơi vào đất người khác
                  {risk.worst && (
                    <>
                      ; đắt nhất {squareName(risk.worst.square)} <b className="text-lacquer-400">{money(risk.worst.rent)}</b> ({Math.round(risk.worst.chance)}%)
                    </>
                  )}
                  .
                </>
              ) : (
                'Trong tầm 2–12 ô tới không có đất người khác phải trả tiền thuê.'
              )}
            </p>
          )}
        </div>
      )
    }
  } else if (state.phase === 'buy' && state.offer !== null) {
    const sq = state.offer
    const price = BOARD[sq] && isBuyable(BOARD[sq]) ? BOARD[sq].price : 0
    title = myTurn ? `Mua ${squareName(sq)}?` : `${nameOf(cur.username)} đang cân nhắc mua ${squareName(sq)}`
    const setInfo = <SetOwners state={state} square={sq} infos={infos} me={me} />
    body = setInfo
    if (myTurn && myPlayer) {
      body = (
        <div className="space-y-2">
          <p className="text-xs text-paper-300">
            Bạn có {money(myPlayer.cash)}
            {myPlayer.cash >= price && (
              <>
                , sau khi mua còn <b className="text-brass-300">{money(myPlayer.cash - price)}</b>
              </>
            )}
            .
          </p>
          {setInfo}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || myPlayer.cash < price} onClick={() => act({ type: 'buy' })}>
              Mua {money(price)}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => act({ type: 'decline' })}>
              {settings.auctions ? 'Không mua (đấu giá)' : 'Không mua'}
            </Button>
          </div>
          {myPlayer.cash < price && <p className="text-xs text-paper-300">Không đủ tiền: chọn ô của bạn trên bàn cờ để cầm cố hoặc bán nhà.</p>}
        </div>
      )
    }
  } else if (state.phase === 'auction' && state.auction) {
    const a = state.auction
    const min = a.high + 1
    title = `Đấu giá ${squareName(a.square)}`
    const amount = Number(bid) || Math.min(myPlayer?.cash ?? 0, a.high + 10)
    body = (
      <div className="space-y-2 text-sm">
        <p>
          Giá cao nhất: <b className="text-brass-300">{a.highBidder ? `${money(a.high)} (${nameOf(a.highBidder)})` : 'chưa có'}</b>
        </p>
        <p className="text-xs text-paper-300">Còn trong cuộc: {a.bidders.map((b) => nameOf(b)).join(', ')}</p>
        {mine && myPlayer ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              inputMode="numeric"
              min={min}
              max={myPlayer.cash}
              value={bid}
              placeholder={String(Math.min(myPlayer.cash, a.high + 10))}
              onChange={(e) => setBid(e.target.value)}
              aria-label="Số tiền trả giá"
              className="h-8 w-24 rounded-control bg-ink-900 px-2 text-paper-50 ring-1 ring-ink-600"
            />
            {[10, 50, 100].map((step) => (
              <Button key={step} size="sm" variant="ghost" disabled={busy || a.high + step > myPlayer.cash} onClick={() => setBid(String(a.high + step))}>
                +{step}
              </Button>
            ))}
            <Button
              size="sm"
              disabled={busy || amount < min || amount > myPlayer.cash}
              onClick={() => {
                act({ type: 'bid', amount })
                setBid('')
              }}
            >
              Trả {money(amount)}
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => act({ type: 'pass' })}>
              Bỏ cuộc
            </Button>
          </div>
        ) : (
          <p className="text-paper-300">Chờ {nameOf(actor)} trả giá…</p>
        )}
      </div>
    )
  } else if (state.phase === 'debt' && state.debts[0]) {
    const d = state.debts[0]
    title = mine ? `Bạn nợ ${nameOf(d.creditor)} ${money(d.amount)}` : `${nameOf(d.debtor)} đang xoay tiền trả nợ ${money(d.amount)}`
    if (mine && myPlayer) {
      body = (
        <div className="space-y-2">
          <p className="text-xs text-paper-300">Chọn ô của bạn trên bàn cờ để bán nhà hoặc cầm cố cho đủ tiền.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || myPlayer.cash < d.amount} onClick={() => act({ type: 'pay' })}>
              Trả {money(d.amount)}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Tuyên bố phá sản? Mọi tài sản của bạn sẽ thuộc về chủ nợ.')) act({ type: 'bankrupt' })
              }}
            >
              Phá sản
            </Button>
          </div>
        </div>
      )
    }
  } else if (state.phase === 'trade' && state.trade) {
    const t = state.trade
    title = mine ? `${nameOf(t.from)} đề nghị trao đổi với bạn` : `${nameOf(t.from)} đề nghị trao đổi với ${nameOf(t.to)}`
    const side = (s: typeof t.give) =>
      [s.cash > 0 ? money(s.cash) : '', ...s.squares.map(squareName), s.jailCards > 0 ? `${s.jailCards} thẻ ra tù` : ''].filter(Boolean).join(', ') || 'không có gì'
    body = (
      <div className="space-y-2 text-sm">
        <p>
          {nameOf(t.from)} đưa: <b>{side(t.give)}</b>
        </p>
        <p>
          {nameOf(t.from)} nhận: <b>{side(t.take)}</b>
        </p>
        {mine && (
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => act({ type: 'accept' })}>
              Đồng ý
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onCounter}>
              Trả giá
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => act({ type: 'reject' })}>
              Từ chối
            </Button>
          </div>
        )}
        {me === t.from && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => act({ type: 'cancel' })}>
            Rút lại đề nghị
          </Button>
        )}
      </div>
    )
  } else if (state.phase === 'done') {
    title = myTurn ? 'Xây nhà, trao đổi hoặc kết thúc lượt' : `${nameOf(cur.username)} đang quản lý tài sản`
    if (myTurn) {
      body = (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => act({ type: 'end' })}>
            Kết thúc lượt
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onTrade}>
            Trao đổi
          </Button>
        </div>
      )
    }
  }

  return (
    <section className={PANEL} aria-live="polite">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="min-w-0 flex-1 font-display text-base font-bold">{title}</h2>
        {state.phase !== 'over' && seconds !== null && (
          <span className={cx('rounded-full px-2 py-0.5 font-mono text-xs font-bold', seconds <= 10 ? 'bg-lacquer-600 text-paper-50' : 'bg-white/10')} aria-label={`Còn ${seconds} giây`}>
            {seconds}s
          </span>
        )}
      </div>
      {body}
    </section>
  )
}

interface SquareCardProps {
  state: TyphuState
  square: number
  infos: PlayerInfo[]
  me: string | null
  busy: boolean
  act: (a: TyphuAction) => void
  onClose: () => void
}

const RENT_LABELS = ['Đất trống', '1 nhà', '2 nhà', '3 nhà', '4 nhà', 'Khách sạn']

export function SquareCard({ state, square, infos, me, busy, act, onClose }: SquareCardProps) {
  const sq = BOARD[square]
  const deed = state.deeds[square]
  const owner = deed?.owner ? infos.find((i) => i.player.username === deed.owner) : undefined
  const actor = actorOf(state)
  const canManage = !!me && actor === me && deed?.owner === me
  const managePhase = state.phase === 'roll' || state.phase === 'buy' || state.phase === 'done'
  const debtPhase = state.phase === 'debt'
  return (
    <section className={PANEL} aria-label={`Thông tin ô ${sq.name}`}>
      <div className="mb-2 flex items-start gap-2">
        {sq.kind === 'lot' && <span aria-hidden="true" className="mt-1 size-4 shrink-0 rounded" style={{ background: GROUP_COLORS[sq.group] }} />}
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold">{sq.name}</h2>
          {sq.kind === 'lot' && <p className="text-xs text-paper-300">Bộ {GROUP_NAMES[sq.group]}</p>}
        </div>
        <button type="button" onClick={onClose} className="rounded-full px-2 text-paper-300 hover:bg-white/10" aria-label="Đóng">
          ✕
        </button>
      </div>
      <div className="space-y-1 text-sm">
        {isBuyable(sq) && (
          <p>
            Giá {money(sq.price)} · Cầm cố {money(mortgageValue(square))}
            {owner && (
              <>
                {' '}· Chủ: <b style={{ color: owner.color }}>{owner.name}</b>
              </>
            )}
            {deed?.mortgaged && <span className="ml-1 text-lacquer-400">(đang cầm cố)</span>}
          </p>
        )}
        {sq.kind === 'lot' && (
          <>
            <table className="w-full text-xs">
              <tbody>
                {sq.rent.map((r, i) => (
                  <tr key={i} className={cx(deed && deed.owner && deed.houses === i && !deed.mortgaged && 'font-bold text-brass-300')}>
                    <td className="py-0.5">{RENT_LABELS[i]}</td>
                    <td className="text-right">{money(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-paper-300">Đủ bộ màu: tiền thuê đất trống gấp đôi. Mỗi nhà {money(sq.house)}, khách sạn thêm {money(sq.house)}.</p>
          </>
        )}
        {sq.kind === 'station' && <p className="text-xs text-paper-300">Tiền thuê theo số ga chủ có: {STATION_RENT.map(money).join(' / ')}.</p>}
        {sq.kind === 'utility' && <p className="text-xs text-paper-300">Tiền thuê: 4 lần số gieo, 10 lần nếu chủ có cả hai công ty.</p>}
        {sq.kind === 'tax' && <p>Nộp {money(sq.amount)} cho ngân hàng.</p>}
        {(sq.kind === 'chance' || sq.kind === 'chest') && <p>Rút một thẻ {sq.name} và làm theo.</p>}
        {sq.kind === 'go' && <p>Đi qua hoặc dừng ở đây nhận $200.</p>}
        {sq.kind === 'jail' && <p>Thăm tù, hoặc ngồi tù nếu bị bắt.</p>}
        {sq.kind === 'gotojail' && <p>Dừng ở đây thì vào tù ngay.</p>}
        {sq.kind === 'parking' && <p>Nghỉ chân. {state.pot > 0 ? `Hũ tiền: ${money(state.pot)}.` : ''}</p>}
        {owner && deed && !deed.mortgaged && (
          <p className="text-xs">
            {owner.player.username === me ? 'Bạn đang thu: ' : 'Tiền thuê hiện tại: '}
            <b className="text-brass-300">{sq.kind === 'utility' ? `${money(rentFor(state, square, 1))} × số gieo` : money(rentFor(state, square, 7))}</b>
          </p>
        )}
        {isBuyable(sq) && <SetOwners state={state} square={square} infos={infos} me={me} />}
      </div>
      {canManage && (managePhase || debtPhase) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {managePhase && sq.kind === 'lot' && (
            <Button size="sm" disabled={busy || !canBuild(state, me, square)} onClick={() => act({ type: 'build', square })}>
              {deed?.houses === 4 ? 'Xây khách sạn' : 'Xây nhà'}
            </Button>
          )}
          {sq.kind === 'lot' && (
            <Button size="sm" variant="secondary" disabled={busy || !canSell(state, me, square)} onClick={() => act({ type: 'sell', square })}>
              Bán nhà
            </Button>
          )}
          <Button size="sm" variant="secondary" disabled={busy || !canMortgage(state, me, square)} onClick={() => act({ type: 'mortgage', square })}>
            Cầm cố +{money(mortgageValue(square))}
          </Button>
          {managePhase && (
            <Button size="sm" variant="secondary" disabled={busy || !canUnmortgage(state, me, square)} onClick={() => act({ type: 'unmortgage', square })}>
              Chuộc {money(unmortgageCost(square))}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
