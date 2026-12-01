// Small stroke icons for the match chrome (kept local so the Ludo folder is self-contained).
import type { ReactNode } from 'react'

function Svg({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export const TimerIcon = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M10 2h4M12 14l3-3" />
    <circle cx={12} cy={14} r={8} />
  </Svg>
)
export const RollIcon = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <rect x={3} y={3} width={18} height={18} rx={4} />
    <path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" />
  </Svg>
)
export const LogIcon = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M8 21h10a2 2 0 002-2V5a2 2 0 00-2-2H8M8 21a3 3 0 01-3-3V6a3 3 0 013-3M8 21V3M12 8h5M12 12h5" />
  </Svg>
)
export const BookIcon = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13" />
  </Svg>
)
export const CloseIcon = ({ size }: { size?: number }) => (
  <Svg size={size}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
)
export const SpeakerIcon = ({ muted, size }: { muted: boolean; size?: number }) => (
  <Svg size={size}>
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
    {muted ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" />}
  </Svg>
)
