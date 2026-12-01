import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom'
import { ErrorState } from '../ui'

/** Router-level error boundary: render crashes and failed lazy chunk loads. */
export function RouteError() {
  const err = useRouteError()
  const notFound = isRouteErrorResponse(err) && err.status === 404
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
