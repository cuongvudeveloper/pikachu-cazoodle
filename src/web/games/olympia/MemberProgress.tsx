import type { MemberProgressProps } from '../types'
import { readOlympiaState } from './contestants'

/** Compact sidebar cell: the contestant's score. */
export default function OlympiaMemberProgress({ member, room }: MemberProgressProps) {
  const player = readOlympiaState(room)?.players.find((p) => p.username === member.user.username)
  if (!player) return null
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-paper-300">
      <span className="font-mono" aria-label={`${player.score} điểm`} title="Điểm">
        {player.score} điểm
      </span>
      {player.eliminated && <span className="font-semibold text-lacquer-400">Rời trận</span>}
    </span>
  )
}
