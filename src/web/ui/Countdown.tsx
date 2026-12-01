import { useEffect, useRef, useState } from 'react'
import { cx } from '../lib/cx'
import { formatClock } from '../lib/format'
import { ClockIcon } from './icons'

/** Seconds left until `endsAt` using a server-time provider; re-renders every 250 ms. */
export function useSecondsLeft(endsAt: number | null, now: () => number): number | null {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (endsAt === null) return
    const t = setInterval(() => setTick((n) => n + 1), 250)
    return () => clearInterval(t)
  }, [endsAt])
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now()) / 1000))
}

export function Clock({ seconds, className, warnBelow = 30 }: { seconds: number; className?: string; warnBelow?: number }) {
  const urgent = seconds <= warnBelow
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums',
        urgent ? 'text-lacquer-400' : 'text-paper-100',
        className,
      )}
    >
      <ClockIcon size={16} />
      <span role="timer" aria-label={`Còn ${formatClock(seconds)}`}>
        {formatClock(seconds)}
      </span>
    </span>
  )
}

export function Countdown({
  endsAt,
  now,
  onDone,
  className,
  warnBelow,
}: {
  endsAt: number
  now: () => number
  onDone?: () => void
  className?: string
  warnBelow?: number
}) {
  const left = useSecondsLeft(endsAt, now)
  const done = left === 0
  const onDoneRef = useRef(onDone)
  const firedFor = useRef<number | null>(null)
  useEffect(() => {
    onDoneRef.current = onDone
  })
  useEffect(() => {
    if (!done || firedFor.current === endsAt) return
    firedFor.current = endsAt
    onDoneRef.current?.()
  }, [done, endsAt])
  return <Clock seconds={left ?? 0} className={className} warnBelow={warnBelow} />
}
