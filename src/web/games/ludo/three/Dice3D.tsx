// A physical-looking die thrown onto a 3D table: it drops, bounces three times and tumbles to a
// stop on the rolled face. Shared by the Ludo and Cờ tỷ phú tables (both lazily loaded chunks).
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { CanvasTexture, Euler, MeshPhysicalMaterial, Quaternion, SRGBColorSpace, Vector3, type Mesh } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { TOP } from './Scenery'

const PIP_LAYOUT: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
/** Face value per BoxGeometry material slot: +x, -x, +y, -y, +z, -z. */
const FACE_VALUES = [3, 4, 1, 6, 2, 5]
/** Euler rotation bringing each value to the top. */
const UP: Record<number, [number, number, number]> = {
  1: [0, 0, 0],
  6: [Math.PI, 0, 0],
  2: [-Math.PI / 2, 0, 0],
  5: [Math.PI / 2, 0, 0],
  3: [0, 0, Math.PI / 2],
  4: [0, 0, -Math.PI / 2],
}

let dieMaterialCache: MeshPhysicalMaterial[] | null = null
function dieMaterials(): MeshPhysicalMaterial[] {
  if (!dieMaterialCache) {
    dieMaterialCache = FACE_VALUES.map((n) => {
      const c = document.createElement('canvas')
      c.width = c.height = 256
      const ctx = c.getContext('2d')
      if (ctx) {
        const bg = ctx.createLinearGradient(0, 0, 256, 256)
        bg.addColorStop(0, '#fffef8')
        bg.addColorStop(1, '#ede2c6')
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, 256, 256)
        const base = n === 1 ? '#c81e3a' : '#2b2418'
        for (const i of PIP_LAYOUT[n]) {
          const px = 56 + (i % 3) * 72
          const py = 56 + Math.floor(i / 3) * 72
          const r = n === 1 ? 34 : 24
          // engraved pip: darker rim, lit centre
          const g = ctx.createRadialGradient(px - r * 0.25, py - r * 0.3, r * 0.1, px, py, r)
          g.addColorStop(0, n === 1 ? '#ef4a63' : '#5a4b36')
          g.addColorStop(1, base)
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(px, py, r, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      const tex = new CanvasTexture(c)
      tex.colorSpace = SRGBColorSpace
      tex.anisotropy = 4
      return new MeshPhysicalMaterial({ map: tex, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.2 })
    })
  }
  return dieMaterialCache
}

const DIE = 0.6
const DIE_GEO = new RoundedBoxGeometry(DIE, DIE, DIE, 3, 0.07)
/** Default surface the die rests on: the Ludo board, just above its raised squares. */
const SURFACE = TOP + 0.07

// A throw: the die drops from above, bounces a few times with less height each time and slides
// into its landing spot while its tumbling slows to a stop on the rolled face. The path is
// computed, not simulated, so it always ends exactly where it should, face up.
const GRAVITY = 34
const DROP = 3.1
const BOUNCES = [0.45, 0.12, 0.03]
const fallTime = (h: number) => Math.sqrt((2 * h) / GRAVITY)
const SEGMENTS = [{ kind: 'fall', h: DROP, dur: fallTime(DROP) }, ...BOUNCES.map((h) => ({ kind: 'bounce', h, dur: 2 * fallTime(h) }))]
export const THROW_SECONDS = SEGMENTS.reduce((t, seg) => t + seg.dur, 0)

/** Height above the resting position at time `time` into the throw. */
function throwHeight(time: number): number {
  let t = time
  for (const seg of SEGMENTS) {
    if (t < seg.dur) {
      if (seg.kind === 'fall') return seg.h - 0.5 * GRAVITY * t * t
      return Math.sqrt(2 * GRAVITY * seg.h) * t - 0.5 * GRAVITY * t * t
    }
    t -= seg.dur
  }
  return 0
}

const Y_AXIS = new Vector3(0, 1, 0)
const _spin = new Quaternion()
const _final = new Quaternion()
const _yaw = new Quaternion()
const _up = new Quaternion()
const _euler = new Euler()

export interface Die3DProps {
  value: number
  nonce: number
  land: [number, number]
  from: [number, number]
  used: boolean
  reducedMotion: boolean
  /** Height of the surface the die lands on. */
  surface?: number
  /** World size of the die's edge (default 0.6). */
  size?: number
}

export function Die3D({ value, nonce, land, from, used, reducedMotion, surface = SURFACE, size = DIE }: Die3DProps) {
  const restY = surface + size / 2
  const mesh = useRef<Mesh>(null)
  const materials = useMemo(() => dieMaterials().map((m) => m.clone()), [])
  const st = useRef({ t: Infinity, yaw: Math.random() * Math.PI * 2, axis: new Vector3(1, 0, 0), turns: 0 })

  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials])

  useEffect(() => {
    if (!nonce) return
    const s = st.current
    s.t = reducedMotion ? Infinity : 0
    s.yaw = Math.random() * Math.PI * 2
    s.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
    s.turns = (3 + Math.random() * 3) * Math.PI * 2
  }, [nonce, reducedMotion])

  useEffect(() => {
    for (const m of materials) {
      m.transparent = used
      m.opacity = used ? 0.45 : 1
    }
  }, [used, materials])

  useFrame((_, dt) => {
    const m = mesh.current
    if (!m) return
    const s = st.current
    if (s.t < THROW_SECONDS) s.t = Math.min(THROW_SECONDS, s.t + dt)
    const t = Math.min(s.t, THROW_SECONDS)
    const k = t / THROW_SECONDS
    // Slide from the throwing point to the landing spot, slowing down as it goes.
    const glide = 1 - (1 - k) ** 2
    m.position.set(from[0] + (land[0] - from[0]) * glide, restY + throwHeight(t), from[1] + (land[1] - from[1]) * glide)
    // Tumble around a random axis, unwinding to exactly the rolled face up.
    const [rx, ry, rz] = UP[value] ?? UP[1]
    _up.setFromEuler(_euler.set(rx, ry, rz))
    _yaw.setFromAxisAngle(Y_AXIS, s.yaw)
    _final.multiplyQuaternions(_yaw, _up)
    _spin.setFromAxisAngle(s.axis, s.turns * (1 - k) ** 2.2)
    m.quaternion.multiplyQuaternions(_spin, _final)
  })

  return <mesh ref={mesh} geometry={DIE_GEO} material={materials} scale={size / DIE} castShadow receiveShadow position={[land[0], restY, land[1]]} />
}
