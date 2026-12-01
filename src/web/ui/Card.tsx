import type { HTMLAttributes } from 'react'
import { cx } from '../lib/cx'

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Raised cards get a brighter border and shadow. */
  raised?: boolean
  padded?: boolean
}

export function Card({ raised, padded = true, className, ...rest }: CardProps) {
  return (
    <div
      className={cx(
        'rounded-card border bg-ink-850/90 backdrop-blur-sm',
        raised ? 'border-ink-600 shadow-lift' : 'border-ink-700/80',
        padded && 'p-4 sm:p-5',
        className,
      )}
      {...rest}
    />
  )
}

export function CardTitle({ className, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cx('font-display text-lg font-semibold text-paper-50', className)} {...rest} />
}
