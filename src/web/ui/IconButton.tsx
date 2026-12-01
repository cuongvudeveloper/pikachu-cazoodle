import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx } from '../lib/cx'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required accessible name (Vietnamese). */
  label: string
  children: ReactNode
  size?: 'sm' | 'md'
  tone?: 'default' | 'danger'
}

export function IconButton({ label, children, size = 'md', tone = 'default', className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        'inline-grid place-items-center rounded-control text-paper-300 transition duration-(--duration-fast) hover:bg-ink-700 disabled:opacity-50',
        tone === 'danger' ? 'hover:text-lacquer-400' : 'hover:text-paper-50',
        size === 'sm' ? 'size-8' : 'size-10',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}
