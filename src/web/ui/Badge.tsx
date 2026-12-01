import type { HTMLAttributes } from 'react'
import { cx } from '../lib/cx'

export type BadgeTone = 'neutral' | 'brass' | 'jade' | 'lacquer' | 'amber' | 'accent'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-ink-700 text-paper-200',
  brass: 'bg-brass-400/15 text-brass-300 ring-1 ring-inset ring-brass-400/30',
  jade: 'bg-jade-500/15 text-jade-400 ring-1 ring-inset ring-jade-500/30',
  lacquer: 'bg-lacquer-500/15 text-lacquer-400 ring-1 ring-inset ring-lacquer-500/30',
  amber: 'bg-amber-400/15 text-amber-400 ring-1 ring-inset ring-amber-400/30',
  accent:
    'bg-[color-mix(in_oklab,var(--accent)_16%,transparent)] text-(color:--accent) ring-1 ring-inset ring-[color-mix(in_oklab,var(--accent)_35%,transparent)]',
}

export function Badge({ tone = 'neutral', className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-xs font-semibold leading-5',
        tones[tone],
        className,
      )}
      {...rest}
    />
  )
}
