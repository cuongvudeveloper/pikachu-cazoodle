import { useEffect, useState } from 'react'
import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom'
import { isChunkLoadError, reloadForNewBuild } from '../lib/chunkReload'
import { ErrorState } from '../ui'

/** Router-level error boundary: render crashes and failed lazy chunk loads. */
export function RouteError() {
  const err = useRouteError()
  const notFound = isRouteErrorResponse(err) && err.status === 404
  // A stale tab after a deploy: reload once into the new build instead of showing the error.
  const [reloading] = useState(() => isChunkLoadError(err) && reloadForNewBuild())

  useEffect(() => {
    if (!notFound && !reloading) console.error('Route error:', err)
  }, [err, notFound, reloading])

  if (reloading) return null
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center justify-center gap-6 px-4 py-20">
      <ErrorState
        title={notFound ? 'Không tìm thấy trang' : 'Có lỗi khi hiển thị trang'}
        error={new Error('render')}
        onRetry={() => window.location.reload()}
        className="w-full"
      />
      <Link to="/" className="text-sm text-brass-300 underline-offset-4 hover:underline">
        Về trang chủ
      </Link>
    </div>
  )
}
