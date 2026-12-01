import { useId, type ReactNode } from 'react'

/** CSS-only tooltip shown on hover and keyboard focus. The trigger is described by the tip. */
export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  const id = useId()
  return (
    <span className="group relative inline-flex" aria-describedby={id}>
      {children}
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 w-max max-w-56 -translate-x-1/2 rounded-chip bg-ink-950 px-2 py-1 text-xs text-paper-100 opacity-0 shadow-float ring-1 ring-ink-600 transition-opacity duration-(--duration-fast) group-focus-within:opacity-100 group-hover:opacity-100"
      >
        {text}
      </span>
    </span>
  )
}
