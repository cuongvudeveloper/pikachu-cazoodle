import type { MemberProgressProps } from '../types'
import { readLudoState, seatScore } from './seats'

/** Compact sidebar cell: điểm chuồng, điểm đường and elimination. */
export default function LudoMemberProgress({ member, room }: MemberProgressProps) {
  const state = readLudoState(room)
  const seat = state?.seats.find((s) => s.username === member.user.username)
  if (!seat) return null
  const { home, track } = seatScore(seat)
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-paper-300">
      <span className="font-mono" aria-label={`Điểm chuồng ${home}, điểm đường ${track}`} title="Điểm chuồng / điểm đường">
        {home}/{track}
      </span>
      {state?.winner === seat.username && <span className="font-semibold text-brass-300">Thắng</span>}
      {seat.eliminated && <span className="font-semibold text-lacquer-400">Bị loại</span>}
    </span>
  )
}
