import { useMemo, useState } from 'react'
import type { RoomMember, RoomView } from '../../../shared/api'
import { cx } from '../../lib/cx'
import { formatNumber } from '../../lib/format'
import { Avatar, Badge, EmptyState, Modal } from '../../ui'
import { ProgressBoard } from './ProgressBoard'
import { readProgress } from './progressView'
import type { ProgressSummary } from './progressView'
import { timeColor } from './timeBar'

interface Contestant {
  member: RoomMember
  progress: ProgressSummary | null
}

function TimeBar({ progress }: { progress: ProgressSummary | null }) {
  const pct = progress && progress.timeLimit > 0 ? Math.min(1, Math.max(0, progress.timeLeft / progress.timeLimit)) : 0
  return (
    <div className="pk-mini-track" role="img" aria-label={`Thời gian còn lại của bàn: ${Math.round(pct * 100)}%`}>
      <i style={{ width: `${pct * 100}%`, background: timeColor(pct) }} />
    </div>
  )
}

function Stats({ progress }: { progress: ProgressSummary | null }) {
  if (!progress) return <span className="text-xs text-paper-400">Đang chờ vào bàn</span>
  return (
    <span className="flex items-baseline gap-2 text-xs tabular-nums text-paper-300">
      <strong className="font-display text-lg font-semibold text-brass-300">{formatNumber(progress.score)}</strong>
      <span>Bàn {progress.level}</span>
      <span>Đổi {progress.blood}</span>
    </span>
  )
}

function Waiting() {
  return (
    <div className="grid aspect-[18/11] place-items-center rounded-control border border-dashed border-ink-600 text-xs text-paper-400">
      Chưa có dữ liệu bàn cờ
    </div>
  )
}

function Card({ c, mine, onOpen }: { c: Contestant; mine: boolean; onOpen: () => void }) {
  const out = c.member.state === 'eliminated'
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      aria-label={`Xem bàn cờ của ${c.member.user.displayName}`}
      className={cx('pk-card', out && 'is-out', mine && 'is-mine')}
    >
      <span className="flex items-center gap-2">
        <Avatar user={c.member.user} size="xs" />
        <span className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-paper-50">
          {c.member.user.displayName}
        </span>
        {out ? (
          <Badge tone="lacquer">Bị loại</Badge>
        ) : (
          mine && <Badge tone="brass">Bạn</Badge>
        )}
      </span>
      {c.progress?.mat ? <ProgressBoard progress={c.progress} /> : <Waiting />}
      <TimeBar progress={c.progress} />
      <Stats progress={c.progress} />
    </div>
  )
}

/**
 * Live mini boards of every contestant, shown to spectators and to players who are out. Click a
 * card to enlarge it; the enlarged board keeps following the contestant's progress.
 */
export function SpectatorGrid({ room, meId }: { room: RoomView; meId: number | null }) {
  const [openId, setOpenId] = useState<number | null>(null)
  const list = useMemo<Contestant[]>(
    () =>
      room.members
        .filter((m) => m.role === 'player')
        .map((member) => ({ member, progress: readProgress(member.progress) }))
        .sort(
          (a, b) =>
            Number(a.member.state === 'eliminated') - Number(b.member.state === 'eliminated') ||
            (b.progress?.score ?? -Infinity) - (a.progress?.score ?? -Infinity),
        ),
    [room.members],
  )
  const open = list.find((c) => c.member.user.id === openId) ?? null

  if (list.length === 0) {
    return (
      <div className="grid h-full place-items-center p-6">
        <EmptyState title="Chưa có người chơi nào" description="Khi có người vào chơi, bàn cờ của họ sẽ hiện trực tiếp ở đây." />
      </div>
    )
  }

  return (
    <>
      <ul className="pk-grid" aria-label="Bàn cờ trực tiếp của người chơi">
        {list.map((c) => (
          <li key={c.member.user.id}>
            <Card c={c} mine={c.member.user.id === meId} onOpen={() => setOpenId(c.member.user.id)} />
          </li>
        ))}
      </ul>
      <Modal
        open={open !== null}
        onClose={() => setOpenId(null)}
        size="lg"
        title={open?.member.user.displayName ?? ''}
        description={open?.member.state === 'eliminated' ? 'Người chơi này đã bị loại.' : 'Đang xem trực tiếp.'}
      >
        {open && (
          <div className="space-y-3">
            <Stats progress={open.progress} />
            <div className="pk-enlarged">
              {open.progress?.mat ? <ProgressBoard progress={open.progress} maxScale={1.35} /> : <Waiting />}
            </div>
            <TimeBar progress={open.progress} />
          </div>
        )}
      </Modal>
    </>
  )
}
