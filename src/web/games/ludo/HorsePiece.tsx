// Horse-head playing piece (round base plus a stylised head), drawn in a 10-unit box centred on
// (0, 0) and scaled to one board cell. Adapted from the reference board's piece.
const HEAD =
  'M-2.2 3.2 C-2.4 1.2 -1.6 -0.2 -0.6 -1.1 C-1.6 -0.9 -2.7 -0.6 -3.3 -1.2 C-3.9 -1.8 -3.2 -2.7 -2.2 -3.3 C-1.2 -4 -0.4 -4.9 0.6 -5.1 L0.8 -6 L1.7 -4.9 C3.2 -4.4 3.9 -2.6 3.6 -0.4 C3.4 1.2 2.6 2 2.6 3.2 Z'

const INK = '#1f1a12'

function Shape({ color }: { color: string }) {
  return (
    <>
      <ellipse cx={0} cy={3.6} rx={4.4} ry={1.7} fill={color} stroke={INK} strokeWidth={0.5} />
      <path d={HEAD} fill={color} stroke={INK} strokeWidth={0.5} strokeLinejoin="round" />
      <path d="M0.6 -5.1 C-0.2 -3.6 -0.4 -2 -0.2 -0.4" fill="none" stroke={INK} strokeOpacity={0.55} strokeWidth={0.45} />
      <circle cx={1.6} cy={-3.2} r={0.45} fill={INK} />
      <path d="M-2.2 3.2 L2.6 3.2" stroke="#fff" strokeOpacity={0.5} strokeWidth={0.4} />
    </>
  )
}

/** Piece inside the board SVG (1 cell = 1 unit). */
export function HorsePiece({ color, dim = false }: { color: string; dim?: boolean }) {
  return (
    <g transform="scale(0.1)" filter="url(#ludo-shadow)" opacity={dim ? 0.55 : 1}>
      <Shape color={color} />
    </g>
  )
}

/** Stand-alone icon for the header and dialogs. */
export function HorseIcon({ color, className = 'size-5' }: { color: string; className?: string }) {
  return (
    <svg viewBox="-5 -6.6 10 12" className={className} aria-hidden="true">
      <Shape color={color} />
    </svg>
  )
}
