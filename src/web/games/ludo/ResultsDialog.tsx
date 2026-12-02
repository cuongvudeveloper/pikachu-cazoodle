import { Modal } from '../../ui'
import { Button } from '../../ui'
import { rankLudo } from '../../../shared/games/ludo/engine'
import type { LudoState } from '../../../shared/games/ludo/types'
import { HorseIcon } from './HorsePiece'
import type { SeatInfo } from './seats'

const REASONS = {
  finished: 'Đã đưa cả 4 ngựa lên bậc 3–6.',
  last_player: 'Các đối thủ đã rời trận.',
} as const

/** Standings at game over (điểm chuồng, then điểm đường), shown until the room page switches to its finished view. */
export function ResultsDialog({ open, onClose, state, infos, myUsername }: { open: boolean; onClose: () => void; state: LudoState; infos: SeatInfo[]; myUsername: string | null }) {
  const ranking = rankLudo(state)
  const winner = infos.find((i) => i.seat.username === (ranking[0]?.username ?? ''))
  const reason = state.reason ? REASONS[state.reason] : ''
  return (
    <Modal
      open={open && state.phase === 'over'}
      onClose={onClose}
      title="Kết quả"
      description={winner ? `${winner.seat.username === myUsername ? 'Bạn thắng!' : `${winner.name} thắng!`} ${reason}` : 'Trận đã kết thúc.'}
      footer={<Button variant="secondary" onClick={onClose}>Xem bàn cờ</Button>}
    >
      <table aria-label="Xếp hạng" className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-paper-400">
          <tr>
            <th className="py-1.5 pr-2">Hạng</th>
            <th className="py-1.5">Người chơi</th>
            <th className="py-1.5 text-right" title="Tổng số bậc của các ngựa trong chuồng đích">Điểm chuồng</th>
            <th className="py-1.5 text-right" title="Tổng số ô đã đi của các ngựa còn trên đường">Điểm đường</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700">
          {ranking.map((row, index) => {
            const info = infos.find((i) => i.seat.username === row.username)
            if (!info) return null
            return (
              <tr key={row.username} className="ludo-row-in" style={{ animationDelay: `${0.15 + index * 0.08}s` }}>
                <td className="py-2.5 pr-2 font-display text-lg font-bold text-brass-300">
                  #{row.placement}
                  {row.placement === 1 && (
                    <span aria-hidden="true" className="ludo-trophy ml-1 text-base">
                      ★
                    </span>
                  )}
                </td>
                <td className="py-2.5">
                  <span className="flex items-center gap-3">
                    <HorseIcon color={info.color} className="size-6" />
                    <span className="min-w-0 truncate font-semibold text-paper-50">
                      {info.name}
                      {row.username === myUsername && <span className="ml-1 text-xs font-normal text-paper-400">(Bạn)</span>}
                    </span>
                    {row.eliminated && <span className="text-xs font-semibold text-lacquer-400">Bị loại</span>}
                  </span>
                </td>
                <td className="py-2.5 text-right text-base font-bold text-paper-50">{row.home}</td>
                <td className="py-2.5 text-right text-paper-300">{row.track}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-paper-400">Xếp theo điểm chuồng trước (ngựa ở bậc 6 được 6 điểm); nếu bằng nhau thì so điểm đường.</p>
    </Modal>
  )
}
