import { netWorth } from '../../../shared/games/typhu/engine'
import type { MemberProgressProps } from '../types'
import { money, readTyphuState } from './model'

/** Compact sidebar cell: cash and net worth, or bankrupt. */
export default function TyphuMemberProgress({ member, room }: MemberProgressProps) {
  const state = readTyphuState(room)
  const player = state?.players.find((p) => p.username === member.user.username)
  if (!state || !player) return null
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-paper-300">
      <span className="font-mono" title="Tiền mặt / tổng tài sản">
        {money(player.cash)} / {money(netWorth(state, player.username))}
      </span>
      {state.winner === player.username && <span className="font-semibold text-brass-300">Tỷ phú</span>}
      {player.bankrupt && <span className="font-semibold text-lacquer-400">Phá sản</span>}
    </span>
  )
}
