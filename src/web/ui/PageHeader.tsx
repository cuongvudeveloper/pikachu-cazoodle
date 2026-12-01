import type { ReactNode } from 'react'
import { cx } from '../lib/cx'

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header className={cx('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0 space-y-1">
        {eyebrow && <div className="text-xs font-semibold tracking-[0.18em] text-brass-400 uppercase">{eyebrow}</div>}
        <h1 className="font-display text-3xl font-semibold tracking-tight text-paper-50 sm:text-4xl">{title}</h1>
        {description && <p className="max-w-2xl text-paper-300">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
