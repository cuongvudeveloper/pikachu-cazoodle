import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import { cx } from '../lib/cx'
import { Spinner } from './Spinner'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent'
export type ButtonSize = 'sm' | 'md' | 'lg'

const base =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold select-none rounded-control transition duration-(--duration-fast) ease-(--ease-snap) active:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress'

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-brass-400 text-ink-950 shadow-[0_1px_0_rgb(255_255_255/0.35)_inset,0_6px_16px_-8px_rgb(225_183_90/0.8)] hover:bg-brass-300',
  secondary: 'bg-ink-700 text-paper-50 ring-1 ring-inset ring-ink-600 hover:bg-ink-600',
  ghost: 'bg-transparent text-paper-200 hover:bg-ink-700/70 hover:text-paper-50',
  danger: 'bg-lacquer-600 text-paper-50 hover:bg-lacquer-500',
  accent:
    'bg-(color:--accent) text-ink-950 shadow-[0_1px_0_rgb(255_255_255/0.3)_inset] hover:brightness-110',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
}

export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string) {
  return cx(base, variants[variant], sizes[size], className)
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  iconLeft?: ReactNode
  iconRight?: ReactNode
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  iconLeft,
  iconRight,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={16} /> : iconLeft}
      {children}
      {!loading && iconRight}
    </button>
  )
}

export interface LinkButtonProps extends LinkProps {
  variant?: ButtonVariant
  size?: ButtonSize
  iconLeft?: ReactNode
  iconRight?: ReactNode
}

/** A router Link that looks like a Button. */
export function LinkButton({
  variant = 'primary',
  size = 'md',
  iconLeft,
  iconRight,
  className,
  children,
  ...rest
}: LinkButtonProps) {
  return (
    <Link className={buttonClasses(variant, size, className)} {...rest}>
      {iconLeft}
      {children}
      {iconRight}
    </Link>
  )
}
