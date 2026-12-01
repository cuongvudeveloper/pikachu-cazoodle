import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from '../lib/cx'

export interface TabItem<V extends string> {
  value: V
  label: ReactNode
}

/** Controlled tab strip (roving tabindex, arrow keys). Render panels yourself with `tabPanelProps`. */
export function Tabs<V extends string>({
  items,
  value,
  onChange,
  label,
  className,
  size = 'md',
  disabled = false,
}: {
  items: ReadonlyArray<TabItem<V>>
  value: V
  onChange: (v: V) => void
  label: string
  className?: string
  size?: 'sm' | 'md'
  disabled?: boolean
}) {
  const id = useId()
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!dir || disabled) return
    e.preventDefault()
    const next = items[(i + dir + items.length) % items.length]
    onChange(next.value)
    document.getElementById(`${id}-${next.value}`)?.focus()
  }
  return (
    <div role="tablist" aria-label={label} className={cx('inline-flex gap-1 rounded-control bg-ink-800 p-1', className)}>
      {items.map((it, i) => {
        const active = it.value === value
        return (
          <button
            key={it.value}
            id={`${id}-${it.value}`}
            role="tab"
            type="button"
            aria-selected={active}
            disabled={disabled}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(it.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              'rounded-chip font-semibold disabled:cursor-not-allowed disabled:opacity-60 transition duration-(--duration-fast)',
              size === 'sm' ? 'px-3 py-1 text-xs' : 'px-4 py-1.5 text-sm',
              active ? 'bg-ink-600 text-paper-50 shadow-sm' : 'text-paper-300 hover:text-paper-50',
            )}
          >
            {it.label}
          </button>
        )
      })}
    </div>
  )
}
