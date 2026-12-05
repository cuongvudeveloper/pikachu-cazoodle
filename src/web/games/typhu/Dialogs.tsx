// Dialogs of the Cờ tỷ phú match: trade offer, results, event log and rules.
import { useEffect, useState } from 'react'
import { BOARD, GROUP_COLORS } from '../../../shared/games/typhu/board'
import { groupHasBuildings, ownedBy, rankTyphu } from '../../../shared/games/typhu/engine'
import { typhuMeta } from '../../../shared/games/typhu/meta'
import type { TradeSide, TyphuAction, TyphuSettings, TyphuState, TyphuTrade } from '../../../shared/games/typhu/types'
import { Button, Modal } from '../../ui'
import { describeEvent, money, textOn, type PlayerInfo } from './model'

interface TradeDialogProps {
  open: boolean
  onClose: () => void
  state: TyphuState
  infos: PlayerInfo[]
  me: string
  initialTo: string | null
  /** The offer being answered: the dialog then sends a counter-offer, starting from its terms. */
  counter?: TyphuTrade | null
  busy: boolean
  act: (a: TyphuAction) => void
}

function SidePicker({ title, state, owner, side, onChange }: { title: string; state: TyphuState; owner: PlayerInfo; side: TradeSide; onChange: (s: TradeSide) => void }) {
  const tradable = ownedBy(state, owner.player.username).filter((sq) => !groupHasBuildings(state, sq))
  const toggle = (sq: number) => onChange({ ...side, squares: side.squares.includes(sq) ? side.squares.filter((s) => s !== sq) : [...side.squares, sq] })
  return (
    <fieldset className="min-w-0 flex-1 space-y-2 rounded-xl bg-white/5 p-3">
      <legend className="px-1 text-sm font-bold">{title}</legend>
      <label className="flex items-center gap-2 text-sm">
        Tiền
        <input
          type="number"
          min={0}
          max={owner.player.cash}
          value={side.cash}
          onChange={(e) => onChange({ ...side, cash: Math.max(0, Math.min(owner.player.cash, Math.floor(Number(e.target.value) || 0))) })}
          className="h-8 w-24 rounded-control bg-ink-900 px-2 ring-1 ring-ink-600"
        />
        <span className="text-xs text-paper-400">/ {money(owner.player.cash)}</span>
      </label>
      {owner.player.jailCards.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          Thẻ ra tù
          <input
            type="number"
            min={0}
            max={owner.player.jailCards.length}
            value={side.jailCards}
            onChange={(e) => onChange({ ...side, jailCards: Math.max(0, Math.min(owner.player.jailCards.length, Math.floor(Number(e.target.value) || 0))) })}
            className="h-8 w-16 rounded-control bg-ink-900 px-2 ring-1 ring-ink-600"
          />
        </label>
      )}
      {tradable.length === 0 ? (
        <p className="text-xs text-paper-400">Không có ô nào trao đổi được (ô có nhà trong bộ phải bán nhà trước).</p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {tradable.map((sq) => {
            const s = BOARD[sq]
            return (
              <li key={sq}>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={side.squares.includes(sq)} onChange={() => toggle(sq)} />
                  {s.kind === 'lot' && <span aria-hidden="true" className="size-3 rounded-sm" style={{ background: GROUP_COLORS[s.group] }} />}
                  {s.name}
                  {state.deeds[sq]?.mortgaged && <span className="text-xs text-lacquer-400">(cầm cố)</span>}
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </fieldset>
  )
}

const EMPTY: TradeSide = { cash: 0, squares: [], jailCards: 0 }

export function TradeDialog({ open, onClose, state, infos, me, initialTo, counter = null, busy, act }: TradeDialogProps) {
  const others = infos.filter((i) => i.player.username !== me && !i.player.bankrupt)
  const [to, setTo] = useState<string>(initialTo ?? others[0]?.player.username ?? '')
  const [give, setGive] = useState<TradeSide>(EMPTY)
  const [take, setTake] = useState<TradeSide>(EMPTY)
  // A refetched state brings a new object with the same offer: only real changes reset the form.
  const counterKey = counter ? JSON.stringify(counter) : ''
  useEffect(() => {
    if (!open) return
    // A counter-offer starts from the offer on the table, seen from this player's side.
    setTo(counter?.from ?? initialTo ?? others[0]?.player.username ?? '')
    setGive(counter ? counter.take : EMPTY)
    setTake(counter ? counter.give : EMPTY)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the dialog opens
  }, [open, initialTo, counterKey])
  const mine = infos.find((i) => i.player.username === me)
  const them = infos.find((i) => i.player.username === to)
  const empty = (s: TradeSide) => s.cash === 0 && s.jailCards === 0 && s.squares.length === 0
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={counter ? 'Trả giá' : 'Đề nghị trao đổi'}
      description={
        counter
          ? 'Sửa lại điều khoản rồi gửi. Người kia có thể đồng ý, từ chối hoặc trả giá tiếp. Nhận đất đang cầm cố phải trả ngay 10% lãi.'
          : 'Chọn những gì bạn đưa và những gì bạn muốn nhận. Người kia có thể đồng ý, từ chối hoặc trả giá lại. Nhận đất đang cầm cố phải trả ngay 10% lãi.'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button
            disabled={busy || !them || (empty(give) && empty(take))}
            onClick={() => {
              act(counter ? { type: 'counter', give, take } : { type: 'offer', to, give, take })
              onClose()
            }}
          >
            {counter ? 'Gửi trả giá' : 'Gửi đề nghị'}
          </Button>
        </>
      }
    >
      <label className="mb-3 flex items-center gap-2 text-sm">
        Trao đổi với
        <select
          value={to}
          disabled={!!counter}
          onChange={(e) => {
            setTo(e.target.value)
            setTake(EMPTY)
          }}
          className="h-8 rounded-control bg-ink-900 px-2 ring-1 ring-ink-600"
        >
          {others.map((o) => (
            <option key={o.player.username} value={o.player.username}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      {mine && them && (
        <div className="flex flex-col gap-3 sm:flex-row">
          <SidePicker title="Bạn đưa" state={state} owner={mine} side={give} onChange={setGive} />
          <SidePicker title={`${them.name} đưa`} state={state} owner={them} side={take} onChange={setTake} />
        </div>
      )}
    </Modal>
  )
}

export function ResultsDialog({ open, onClose, state, infos, me }: { open: boolean; onClose: () => void; state: TyphuState; infos: PlayerInfo[]; me: string | null }) {
  const ranking = rankTyphu(state)
  const winner = infos.find((i) => i.player.username === ranking[0]?.username)
  return (
    <Modal
      open={open && state.phase === 'over'}
      onClose={onClose}
      title="Kết quả"
      description={winner ? (winner.player.username === me ? 'Bạn là tỷ phú!' : `${winner.name} là tỷ phú!`) : 'Trận đã kết thúc.'}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Xem bàn cờ
        </Button>
      }
    >
      <table aria-label="Xếp hạng" className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-paper-400">
          <tr>
            <th className="py-1.5 pr-2">Hạng</th>
            <th className="py-1.5">Người chơi</th>
            <th className="py-1.5 text-right">Tổng tài sản</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700">
          {ranking.map((row) => {
            const info = infos.find((i) => i.player.username === row.username)
            if (!info) return null
            return (
              <tr key={row.username}>
                <td className="py-2.5 pr-2 font-display text-lg font-bold text-brass-300">#{row.placement}</td>
                <td className="py-2.5">
                  <span className="flex items-center gap-2">
                    <span className="grid size-6 place-items-center rounded-full text-[10px] font-bold" style={{ background: info.color, color: textOn(info.color) }}>
                      {info.badge}
                    </span>
                    <span className="font-semibold">{info.name}</span>
                    {row.bankrupt && <span className="text-xs font-semibold text-lacquer-400">Phá sản</span>}
                  </span>
                </td>
                <td className="py-2.5 text-right font-bold">{money(row.worth)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-paper-400">Tổng tài sản = tiền mặt + giá đất (đất cầm cố tính nửa giá) + giá nhà đã xây.</p>
    </Modal>
  )
}

export function LogDialog({ open, onClose, state, nameOf }: { open: boolean; onClose: () => void; state: TyphuState; nameOf: (u: string) => string }) {
  return (
    <Modal open={open} onClose={onClose} title="Diễn biến" variant="drawer">
      <ol className="space-y-1.5 text-sm">
        {[...state.log].reverse().map((e, i) => (
          <li key={`${state.moveCount}-${i}`} className="rounded-lg bg-white/5 px-2 py-1">
            {describeEvent(e, nameOf)}
          </li>
        ))}
      </ol>
    </Modal>
  )
}

export function RulesDialog({ open, onClose, settings }: { open: boolean; onClose: () => void; settings: TyphuSettings }) {
  return (
    <Modal open={open} onClose={onClose} title="Hướng dẫn Cờ tỷ phú" size="lg">
      <ul className="list-disc space-y-1.5 pl-5 text-sm">
        {typhuMeta.rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-paper-300">
        Phòng này: đấu giá {settings.auctions ? 'bật' : 'tắt'} · hũ tiền Bãi đỗ xe {settings.freeParking ? 'bật' : 'tắt'} · {settings.turnSeconds} giây mỗi lượt. Bấm vào một ô trên bàn cờ để xem giá, tiền thuê và xây nhà, cầm cố.
      </p>
    </Modal>
  )
}
