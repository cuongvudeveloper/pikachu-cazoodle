import type { ReactNode } from 'react'
import { cx } from '../lib/cx'

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cx(
        'flex flex-col items-center gap-3 rounded-card border border-dashed border-ink-600 bg-ink-900/40 px-6 py-10 text-center',
        className,
      )}
    >
      {icon && <div className="grid size-12 place-items-center rounded-full bg-ink-800 text-brass-400">{icon}</div>}
      <h3 className="font-display text-lg font-semibold text-paper-50">{title}</h3>
      {description && <p className="max-w-sm text-sm text-paper-300">{description}</p>}
      {action}
    </div>
  )
}
