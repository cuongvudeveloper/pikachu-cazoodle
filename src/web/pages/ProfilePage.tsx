import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { GameStats } from '../../shared/api'
import { api } from '../lib/api'
import { accentStyle } from '../lib/accent'
import { useAuth } from '../lib/auth'
import { ApiRequestError } from '../lib/errors'
import { useGames } from '../lib/games'
import { formatDate, formatDuration, formatNumber, timeAgo } from '../lib/format'
import { useQuery } from '../lib/usePolling'
import { MatchHistory } from '../components/MatchHistory'
import { ProfileForm } from '../components/ProfileForm'
import { QueryBoundary } from '../components/QueryBoundary'
import { useSocial } from '../components/social/SocialProvider'
import { Avatar, Button, Card, EmptyState, Modal, Skeleton } from '../ui'
import { ChatIcon, EditIcon } from '../ui/icons'
import { NotFoundView } from './NotFoundPage'

function Figure({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dd className="font-display text-xl font-semibold tabular-nums text-paper-50">{value}</dd>
      <dt className="text-[11px] tracking-wide text-paper-400 uppercase">{label}</dt>
    </div>
  )
}

function StatsCard({ stats }: { stats: GameStats }) {
  const { get } = useGames()
  const meta = get(stats.gameId)
  const winRate = stats.played > 0 ? Math.round((stats.wins / stats.played) * 100) : 0
  return (
    <Card style={accentStyle(meta?.accent ?? '#e1b75a')} className="border-t-2 border-t-(--accent)">
      <h3 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold text-paper-50">
        <span aria-hidden="true">{meta?.icon}</span>
        <Link to={`/games/${stats.gameId}`} className="hover:text-brass-300">{meta?.name ?? stats.gameId}</Link>
      </h3>
      <dl className="grid grid-cols-3 gap-3">
        <Figure label="Điểm Elo" value={formatNumber(stats.rating)} />
        <Figure label="Số trận" value={stats.played} />
        <Figure label="Thắng" value={`${stats.wins} (${winRate}%)`} />
        <Figure label="Điểm cao nhất" value={formatNumber(stats.bestScore)} />
        <Figure label="Tổng điểm" value={formatNumber(stats.totalScore)} />
        <Figure label="Thời gian chơi" value={formatDuration(stats.totalSeconds)} />
      </dl>
    </Card>
  )
}

export function Component() {
  const { username = '' } = useParams()
  const { user: me, setUser } = useAuth()
  const { games } = useGames()
  const q = useQuery((signal) => api.user(username, { signal }), `u:${username}`, { enabled: username !== '' })
  const [editing, setEditing] = useState(false)
  const { openDm } = useSocial()

  if (q.error instanceof ApiRequestError && q.error.code === 'not_found') {
    return <NotFoundView title="Không tìm thấy người chơi" description={`Không có tài khoản nào tên @${username}.`} />
  }
  const isOwner = !!me && me.username.toLowerCase() === username.toLowerCase()

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-8">
      <QueryBoundary
        query={q}
        errorTitle="Không tải được hồ sơ"
        skeleton={
          <div className="space-y-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-48" />
          </div>
        }
      >
        {({ user, stats }) => {
          const shown = isOwner && me ? { ...user, ...me } : user
          return (
            <>
              <section className="flex flex-wrap items-center gap-5 rounded-sheet border border-ink-600 bg-ink-850 p-5 shadow-lift sm:p-6">
                <Avatar user={shown} size="xl" online={user.lastSeenAt !== null && Date.now() - user.lastSeenAt < 60_000} />
                <div className="min-w-0 flex-1 space-y-1">
                  <h1 className="truncate font-display text-3xl font-semibold text-paper-50">{shown.displayName}</h1>
                  <p className="text-sm text-paper-400">
                    @{user.username} - tham gia {formatDate(user.createdAt)}
                    {user.lastSeenAt ? ` - hoạt động ${timeAgo(user.lastSeenAt)}` : ''}
                  </p>
                  {shown.bio ? (
                    <p className="max-w-xl pt-1 whitespace-pre-line text-paper-200">{shown.bio}</p>
                  ) : (
                    <p className="pt-1 text-sm text-paper-400 italic">Chưa có giới thiệu.</p>
                  )}
                </div>
                {!isOwner && me && (
                  <Button variant="secondary" iconLeft={<ChatIcon size={16} />} onClick={() => openDm(user)}>
                    Nhắn tin
                  </Button>
                )}
                {isOwner && (
                  <Button variant="secondary" iconLeft={<EditIcon size={16} />} onClick={() => setEditing(true)}>
                    Sửa hồ sơ
                  </Button>
                )}
              </section>

              <section aria-labelledby="stats-h" className="space-y-3">
                <h2 id="stats-h" className="font-display text-2xl font-semibold text-paper-50">
                  Thành tích
                </h2>
                {stats.length === 0 ? (
                  <EmptyState title="Chưa có thống kê" description={`${shown.displayName} chưa chơi trận nào. ${games.length ? 'Rủ họ vào chơi một trận nhé!' : ''}`} />
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {stats.map((s) => (
                      <StatsCard key={s.gameId} stats={s} />
                    ))}
                  </div>
                )}
              </section>

              <MatchHistory username={user.username} />

              {isOwner && me && (
                <Modal open={editing} onClose={() => setEditing(false)} title="Sửa hồ sơ">
                  <ProfileForm
                    user={me}
                    onSaved={(u) => {
                      setUser(u)
                      setEditing(false)
                      void q.refresh()
                    }}
                  />
                </Modal>
              )}
            </>
          )
        }}
      </QueryBoundary>
    </div>
  )
}
