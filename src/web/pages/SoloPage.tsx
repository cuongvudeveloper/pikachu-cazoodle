import { Suspense } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useGames } from '../lib/games'
import { WEB_GAMES } from '../games'
import { isGameId } from '../../shared/games/index'
import { Badge, ErrorState, Skeleton, Spinner } from '../ui'
import { NotFoundView } from './NotFoundPage'

export function Component() {
  const { gameId } = useParams()
  const { user, loading: authLoading } = useAuth()
  const { get, loading, error, retry } = useGames()
  const meta = gameId ? get(gameId) : undefined
  const Solo = gameId && isGameId(gameId) ? WEB_GAMES[gameId].Solo : undefined

  if (loading) return <div className="mx-auto max-w-3xl px-4 py-8"><Skeleton className="h-64" /></div>
  if (error) return <div className="mx-auto max-w-xl px-4 py-12"><ErrorState error={error} onRetry={retry} /></div>
  if (!meta || !Solo) return <NotFoundView title="Trò chơi này chưa có chế độ chơi một mình" />

  return (
    <div>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 text-sm">
        <Link to={`/games/${meta.id}`} className="text-paper-300 hover:text-brass-300">
          &larr; {meta.name}
        </Link>
        <Badge tone="neutral">Chơi một mình</Badge>
        {!authLoading && !user && (
          <span className="text-paper-400">
            Bạn chưa đăng nhập.{' '}
            <Link to={`/login?next=${encodeURIComponent(`/solo/${meta.id}`)}`} className="text-brass-300 hover:underline">
              Đăng nhập
            </Link>{' '}
            để lưu kết quả.
          </span>
        )}
      </div>
      <Suspense fallback={<div className="grid min-h-[50dvh] place-items-center"><Spinner size={32} label="Đang tải trò chơi" /></div>}>
        <Solo me={user} />
      </Suspense>
    </div>
  )
}
