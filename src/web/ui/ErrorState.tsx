import { errorMessage } from '../lib/errors'
import { Button } from './Button'
import { RefreshIcon, WarningIcon } from './icons'
import { cx } from '../lib/cx'

export function ErrorState({
  error,
  title = 'Không tải được dữ liệu',
  onRetry,
  className,
  compact,
}: {
  error?: unknown
  title?: string
  onRetry?: () => void
  className?: string
  compact?: boolean
}) {
  return (
    <div
      role="alert"
      className={cx(
        'flex flex-col items-center gap-3 rounded-card border border-lacquer-500/30 bg-lacquer-600/10 text-center',
        compact ? 'px-4 py-5' : 'px-6 py-10',
        className,
      )}
    >
      <WarningIcon size={28} className="text-lacquer-400" />
      <h3 className="font-display text-lg font-semibold text-paper-50">{title}</h3>
      <p className="max-w-md text-sm text-paper-200">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" iconLeft={<RefreshIcon size={16} />} onClick={onRetry}>
          Thử lại
        </Button>
      )}
    </div>
  )
}
