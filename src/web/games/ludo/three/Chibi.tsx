// Shared chibi body for the toy figures: legs, torso, arms, head with eyes. A figure is this body
// plus an outfit (colours), headgear and a signature prop. Feet sit at y = 0, total height ~0.8.
// Arms are groups pivoting at the shoulder; held items extend along the arm's local -y axis.
import type { ReactNode } from 'react'
import { Bx, Co, Cy, Sp, type V3 } from './parts'

export type Pose = 'down' | 'out' | 'wide' | 'forward' | 'up' | 'hip'

const POSES: Record<Pose, [number, number]> = {
  down: [0, 0.12],
  out: [0, 1.2],
  wide: [0.2, 0.7],
  forward: [-1.45, 0.1],
  up: [0, 2.7],
  hip: [0.15, 0.85],
}

export interface ChibiProps {
  skin?: string
  top: string
  bottom?: string
  shoes?: string
  sleeve?: string
  hand?: string
  /** When set the legs show skin/socks below shorts of this colour. */
  shorts?: string
  socks?: string
  /** Draw a skirt/dress instead of hips and legs in `bottom`. */
  dress?: boolean
  eyes?: boolean
  left?: Pose
  right?: Pose
  leftItem?: ReactNode
  rightItem?: ReactNode
  /** Drawn in head-local coordinates (origin at the head centre). */
  head?: ReactNode
  /** Drawn in body coordinates (origin between the feet). */
  body?: ReactNode
  /** Torso detail drawn on the front (+z) of the chest, torso-local origin at y = 0.355. */
  chest?: ReactNode
}

function Arm({ side, pose, sleeve, hand, item }: { side: 1 | -1; pose: Pose; sleeve: string; hand: string; item?: ReactNode }) {
  const [rx, rz] = POSES[pose]
  return (
    <group position={[side * 0.18, 0.46, 0]} rotation={[rx, 0, side * rz]}>
      <Cy s={[0.036, 0.16]} p={[0, -0.08, 0]} c={sleeve} />
      <Sp s={0.042} p={[0, -0.17, 0]} c={hand} />
      {item && <group position={[0, -0.17, 0]}>{item}</group>}
    </group>
  )
}

function Leg({ side, color, shoes }: { side: 1 | -1; color: string; shoes: string }) {
  return (
    <group position={[side * 0.065, 0.2, 0]}>
      <Cy s={[0.046, 0.17]} p={[0, -0.085, 0]} c={color} />
      <Bx s={[0.1, 0.04, 0.14]} p={[0, -0.18, 0.02]} c={shoes} />
    </group>
  )
}

export function Chibi({
  skin = '#f1c7a1',
  top,
  bottom = '#333333',
  shoes = '#222222',
  sleeve,
  hand,
  shorts,
  socks,
  dress = false,
  eyes = true,
  left = 'down',
  right = 'down',
  leftItem,
  rightItem,
  head,
  body,
  chest,
}: ChibiProps) {
  const legColor = dress ? skin : shorts ? (socks ?? skin) : bottom
  return (
    <group>
      <Leg side={-1} color={legColor} shoes={shoes} />
      <Leg side={1} color={legColor} shoes={shoes} />
      {dress ? (
        <Cy s={[0.19, 0.2]} p={[0, 0.2, 0]} c={bottom} />
      ) : (
        <Bx s={[0.27, 0.1, 0.17]} p={[0, 0.21, 0]} c={shorts ?? bottom} />
      )}
      <Bx s={[0.28, 0.27, 0.17]} p={[0, 0.355, 0]} c={top} />
      {chest && <group position={[0, 0.355, 0.086]}>{chest}</group>}
      <Arm side={-1} pose={left} sleeve={sleeve ?? top} hand={hand ?? skin} item={leftItem} />
      <Arm side={1} pose={right} sleeve={sleeve ?? top} hand={hand ?? skin} item={rightItem} />
      <group position={[0, 0.65, 0]}>
        <Sp s={0.15} c={skin} />
        {eyes && (
          <>
            <Sp s={[0.02, 0.026, 0.012]} p={[-0.055, 0.01, 0.142]} c="#1c1c1c" shadow={false} />
            <Sp s={[0.02, 0.026, 0.012]} p={[0.055, 0.01, 0.142]} c="#1c1c1c" shadow={false} />
          </>
        )}
        {head}
      </group>
      {body}
    </group>
  )
}

// --- headgear helpers (head-local coordinates) ---------------------------------------------

/** Hair that covers the top and back of the head. */
export function Hair({ c, back = 0, y = 0.035 }: { c: string; back?: number; y?: number }) {
  return (
    <>
      <Sp s={[0.158, 0.15, 0.158]} p={[0, y, -0.03]} c={c} rough={0.85} />
      {back > 0 && <Sp s={[0.15, back, 0.07]} p={[0, -back * 0.45, -0.1]} c={c} rough={0.85} />}
    </>
  )
}

/** Hair spikes: [x, y, z, tiltX, tiltZ, length]. */
export function Spikes({ c, list }: { c: string; list: ReadonlyArray<[number, number, number, number, number, number?]> }) {
  return (
    <>
      {list.map(([x, y, z, rx, rz, h = 0.12], i) => (
        <group key={i} position={[x, y, z]} rotation={[rx, 0, rz]}>
          <Co s={[0.045, h]} p={[0, h / 2, 0]} c={c} rough={0.85} />
        </group>
      ))}
    </>
  )
}

/** Round glasses: two dark rims with pale lenses. */
export function Glasses({ rim = '#1d1d1d', y = 0.02 }: { rim?: string; y?: number }) {
  const eye: V3[] = [
    [-0.06, y, 0.144],
    [0.06, y, 0.144],
  ]
  return (
    <>
      {eye.map((p, i) => (
        <group key={i}>
          <Cy s={[0.05, 0.012]} p={p} r={[Math.PI / 2, 0, 0]} c={rim} shadow={false} />
          <Cy s={[0.038, 0.014]} p={[p[0], p[1], p[2] + 0.002]} r={[Math.PI / 2, 0, 0]} c="#cfe8f5" rough={0.2} shadow={false} />
        </group>
      ))}
      <Bx s={[0.04, 0.01, 0.01]} p={[0, y, 0.15]} c={rim} shadow={false} />
    </>
  )
}

/** Headband across the forehead with a metal plate. */
export function Headband({ c, plate = '#c7ced6' }: { c: string; plate?: string }) {
  return (
    <>
      <Cy s={[0.158, 0.04]} p={[0, 0.07, 0]} c={c} rough={0.8} />
      <Bx s={[0.09, 0.052, 0.012]} p={[0, 0.07, 0.158]} c={plate} metal={0.7} rough={0.3} />
    </>
  )
}

/** Cape hanging from the shoulders. */
export function Cape({ c, len = 0.42, w = 0.3 }: { c: string; len?: number; w?: number }) {
  return <Bx s={[w, len, 0.022]} p={[0, 0.47 - len / 2, -0.115]} r={[0.12, 0, 0]} c={c} rough={0.85} />
}
