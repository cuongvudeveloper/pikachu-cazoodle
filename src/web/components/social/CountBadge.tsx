import { cx } from '../../lib/cx'

/** Small unread/online counter pinned to a corner of an icon button. Renders nothing for 0. */
export function CountBadge({ count, tone = 'lacquer', className }: { count: number; tone?: 'lacquer' | 'jade'; className?: string }) {
  if (count <= 0) return null
  return (
    <span
      aria-hidden="true"
      className={cx(
        'pointer-events-none absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full px-1 text-[11px] leading-5 font-bold tabular-nums ring-2 ring-ink-900',
        tone === 'jade' ? 'bg-jade-500 text-ink-950' : 'bg-lacquer-500 text-paper-50',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}
