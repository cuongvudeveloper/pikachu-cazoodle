import type { CSSProperties } from 'react'
import { cx } from '../../lib/cx'

/** Pip positions on a 3x3 grid (row-major index 0..8) per face value. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

/** Cube rotation [x, y] in degrees that brings each value to the front. */
const FACE_ROTATION: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }

const FACES: ReadonlyArray<readonly [number, string]> = [
  [1, 'translateZ(var(--h))'],
  [6, 'rotateY(180deg) translateZ(var(--h))'],
  [2, 'rotateY(90deg) translateZ(var(--h))'],
  [5, 'rotateY(-90deg) translateZ(var(--h))'],
  [3, 'rotateX(90deg) translateZ(var(--h))'],
  [4, 'rotateX(-90deg) translateZ(var(--h))'],
]

/** CSS 3D die in a tilted cube. Every increment of `spins` adds full turns, so it tumbles per roll. */
export function Dice({ value, spins, dimmed = false, second = false }: { value: number | null; spins: number; dimmed?: boolean; second?: boolean }) {
  const [x, y] = FACE_ROTATION[value ?? 1] ?? FACE_ROTATION[1]
  const transform = `rotateX(${x + spins * (second ? 360 : 720)}deg) rotateY(${y + spins * (second ? 720 : 360)}deg)`
  return (
    <div
      role="img"
      aria-label={value === null ? 'Xúc xắc chưa gieo' : `Xúc xắc: ${value}`}
      className={cx('ludo-die', dimmed && 'opacity-40')}
      style={{ '--h': '22px' } as CSSProperties}
    >
      <div className="ludo-die-tilt">
        <div className="ludo-die-cube" style={{ transform }}>
          {FACES.map(([face, t]) => (
            <div key={face} className="ludo-die-face" style={{ transform: t }}>
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} className={PIPS[face].includes(i) ? 'ludo-die-pip' : ''} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
