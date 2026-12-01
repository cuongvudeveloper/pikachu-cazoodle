import { useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { cx } from '../lib/cx'
import { EyeIcon } from './icons'

const control =
  'w-full rounded-control border bg-ink-900 px-3 text-paper-50 placeholder:text-paper-400 transition duration-(--duration-fast) focus:border-brass-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brass-400/40 disabled:cursor-not-allowed disabled:opacity-60'

interface FieldChrome {
  label: string
  hint?: ReactNode
  error?: string | null
}

function FieldShell({
  id,
  label,
  hint,
  error,
  children,
  className,
}: FieldChrome & { id: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium text-paper-100">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} role="alert" className="text-xs text-lacquer-400">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="text-xs text-paper-400">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'>, FieldChrome {
  id?: string
  wrapperClassName?: string
}

export function Input({ label, hint, error, id, className, wrapperClassName, ...rest }: InputProps) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <FieldShell id={fid} label={label} hint={hint} error={error} className={wrapperClassName}>
      <input
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${fid}-msg` : undefined}
        className={cx(control, 'h-10', error ? 'border-lacquer-500' : 'border-ink-600', className)}
        {...rest}
      />
    </FieldShell>
  )
}

export function PasswordInput({ label, hint, error, id, className, wrapperClassName, ...rest }: InputProps) {
  const auto = useId()
  const fid = id ?? auto
  const [shown, setShown] = useState(false)
  return (
    <FieldShell id={fid} label={label} hint={hint} error={error} className={wrapperClassName}>
      <div className="relative">
        <input
          id={fid}
          type={shown ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${fid}-msg` : undefined}
          className={cx(control, 'h-10 pr-11', error ? 'border-lacquer-500' : 'border-ink-600', className)}
          {...rest}
        />
        <button
          type="button"
          aria-label={shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          aria-pressed={shown}
          onClick={() => setShown((s) => !s)}
          className={cx(
            'absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-control hover:text-paper-50',
            shown ? 'text-brass-400' : 'text-paper-400',
          )}
        >
          <EyeIcon size={18} />
        </button>
      </div>
    </FieldShell>
  )
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'>, FieldChrome {
  id?: string
  options: ReadonlyArray<{ value: string; label: string; disabled?: boolean }>
  wrapperClassName?: string
}

export function Select({ label, hint, error, id, options, className, wrapperClassName, ...rest }: SelectProps) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <FieldShell id={fid} label={label} hint={hint} error={error} className={wrapperClassName}>
      <select
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${fid}-msg` : undefined}
        className={cx(control, 'h-10 appearance-none bg-ink-900', error ? 'border-lacquer-500' : 'border-ink-600', className)}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  )
}

export interface ToggleProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  hint?: ReactNode
  disabled?: boolean
  id?: string
}

/** A switch (role="switch") with its label and optional help text. */
export function Toggle({ label, checked, onChange, hint, disabled, id }: ToggleProps) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={fid} className="block text-sm font-medium text-paper-100">
          {label}
        </label>
        {hint && <p className="text-xs text-paper-400">{hint}</p>}
      </div>
      <button
        id={fid}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-(--duration-base) disabled:opacity-50',
          checked ? 'bg-brass-400' : 'bg-ink-600',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 left-0.5 size-5 rounded-full bg-paper-50 shadow transition-transform duration-(--duration-base) ease-(--ease-snap)',
            checked && 'translate-x-5',
          )}
        />
      </button>
    </div>
  )
}

export interface NumberFieldProps extends FieldChrome {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  id?: string
}

/** Numeric input with +/- steppers. Emits NaN while the text is not a number; clamps on blur. */
export function NumberField({ label, hint, error, value, onChange, min, max, step = 1, disabled, id }: NumberFieldProps) {
  const auto = useId()
  const fid = id ?? auto
  const [draft, setDraft] = useState<string | null>(null)
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
  const bump = (dir: 1 | -1) => {
    setDraft(null)
    onChange(clamp((Number.isFinite(value) ? value : (min ?? 0)) + dir * step))
  }
  const stepper =
    'grid w-9 shrink-0 place-items-center text-paper-300 hover:bg-ink-700 hover:text-paper-50 disabled:opacity-40'
  return (
    <FieldShell id={fid} label={label} hint={hint} error={error}>
      <div
        className={cx(
          'flex h-10 overflow-hidden rounded-control border bg-ink-900 focus-within:border-brass-400',
          error ? 'border-lacquer-500' : 'border-ink-600',
        )}
      >
        <button
          type="button"
          aria-label={`Giảm ${label}`}
          className={stepper}
          disabled={disabled || (min !== undefined && value <= min)}
          onClick={() => bump(-1)}
        >
          -
        </button>
        <input
          id={fid}
          inputMode="numeric"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${fid}-msg` : undefined}
          className="w-full min-w-0 bg-transparent text-center text-paper-50 tabular-nums focus:outline-none"
          value={draft ?? (Number.isNaN(value) ? '' : String(value))}
          onChange={(e) => {
            const text = e.target.value
            setDraft(text)
            onChange(text.trim() === '' ? NaN : Number(text))
          }}
          onBlur={() => {
            if (draft === null) return
            setDraft(null)
            if (!Number.isFinite(value)) return onChange(clamp(min ?? 0))
            onChange(clamp(value))
          }}
        />
        <button
          type="button"
          aria-label={`Tăng ${label}`}
          className={stepper}
          disabled={disabled || (max !== undefined && value >= max)}
          onClick={() => bump(1)}
        >
          +
        </button>
      </div>
    </FieldShell>
  )
}
