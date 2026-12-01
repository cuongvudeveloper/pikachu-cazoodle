import type { ReactNode } from 'react'
import type { PollingResult } from '../lib/usePolling'
import { ErrorState } from '../ui'

/**
 * Renders loading / error / content for a query. `data` is passed to `children` once available;
 * an error with stale data keeps showing the data (polling hiccups should not blank the page).
 */
export function QueryBoundary<T>({
  query,
  skeleton,
  errorTitle,
  children,
  compact,
}: {
  query: PollingResult<T>
  skeleton: ReactNode
  errorTitle?: string
  children: (data: T) => ReactNode
  compact?: boolean
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>
  if (query.error) {
    return <ErrorState error={query.error} title={errorTitle} compact={compact} onRetry={() => void query.refresh()} />
  }
  return <>{skeleton}</>
}
