// Low-level building blocks for the toy figures: shared unit geometries, cached materials and
// tiny primitive wrappers. Every mesh reuses one geometry and a cached material, so a whole
// board of figures costs only a handful of GPU resources.
import { useMemo } from 'react'
import { BoxGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry, SRGBColorSpace } from 'three'

export type V3 = [number, number, number]

const GEO = {
  box: new BoxGeometry(1, 1, 1),
  sphere: new SphereGeometry(1, 16, 12),
  cyl: new CylinderGeometry(1, 1, 1, 14),
  cone: new ConeGeometry(1, 1, 8),
}

const materials = new Map<string, MeshStandardMaterial>()

/** Cached standard material; identical looks share one instance. */
export function mat(color: string, rough = 0.7, metal = 0, emissive?: string): MeshStandardMaterial {
  const key = `${color}|${rough}|${metal}|${emissive ?? ''}`
  let m = materials.get(key)
  if (!m) {
    m = new MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: emissive ?? '#000000', emissiveIntensity: emissive ? 0.8 : 0 })
    materials.set(key, m)
  }
  return m
}

const glossMaterials = new Map<string, MeshStandardMaterial>()

let lowPower: boolean | null = null
/** True on small or touch-first screens: callers cap DPR and skip costly effects (clearcoat, extra lights). */
export function isLowPower(): boolean {
  if (lowPower === null) lowPower = typeof window !== 'undefined' && window.matchMedia('(max-width: 639px), (pointer: coarse)').matches
  return lowPower
}

/** Cached lacquered material (clearcoat) for board pieces: glossy lanes, brass trim, podium. */
export function glossMat(color: string, rough = 0.45, metal = 0, coat = 0.6): MeshStandardMaterial {
  const key = `${color}|${rough}|${metal}|${coat}`
  let m = glossMaterials.get(key)
  if (!m) {
    // Clearcoat doubles the fragment cost, so low-power devices get a plain standard material.
    m = isLowPower() ? new MeshStandardMaterial({ color, roughness: Math.max(0.3, rough - 0.1), metalness: metal }) : new MeshPhysicalMaterial({ color, roughness: rough, metalness: metal, clearcoat: coat, clearcoatRoughness: 0.28 })
    glossMaterials.set(key, m)
  }
  return m
}

const _a = new Color()
const _b = new Color()
/** Mix colour `a` towards `b` by `t` (0..1) and return a hex string. */
export function mix(a: string, b: string, t: number): string {
  return `#${_a.set(a).lerp(_b.set(b), t).getHexString()}`
}

interface PartProps {
  c: string
  p?: V3
  r?: V3
  rough?: number
  metal?: number
  glow?: string
  shadow?: boolean
  /** Optional clearcoat strength (0..1): switches the part to the lacquered material. */
  coat?: number
  receive?: boolean
}

function Part({ shape, scale, c, p = [0, 0, 0], r, rough, metal, glow, shadow = true, coat, receive = false }: PartProps & { shape: keyof typeof GEO; scale: V3 }) {
  const material = coat === undefined ? mat(c, rough, metal, glow) : glossMat(c, rough, metal, coat)
  return <mesh geometry={GEO[shape]} material={material} position={p} rotation={r} scale={scale} castShadow={shadow} receiveShadow={receive} />
}

/** Box of size [w, h, d]. */
export function Bx({ s, ...rest }: PartProps & { s: V3 }) {
  return <Part shape="box" scale={s} {...rest} />
}

/** Sphere; `s` is a radius or per-axis radii. */
export function Sp({ s, ...rest }: PartProps & { s: number | V3 }) {
  return <Part shape="sphere" scale={typeof s === 'number' ? [s, s, s] : s} {...rest} />
}

/** Cylinder along y with radius `s[0]` and height `s[1]`. */
export function Cy({ s, ...rest }: PartProps & { s: [number, number] }) {
  return <Part shape="cyl" scale={[s[0], s[1], s[0]]} {...rest} />
}

/** Cone along y (apex up) with base radius `s[0]` and height `s[1]`. */
export function Co({ s, ...rest }: PartProps & { s: [number, number] }) {
  return <Part shape="cone" scale={[s[0], s[1], s[0]]} {...rest} />
}

const textures = new Map<string, CanvasTexture>()

function labelTexture(text: string, fg: string): CanvasTexture {
  const key = `${text}|${fg}`
  let t = textures.get(key)
  if (!t) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = fg
      ctx.font = 'bold 96px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, 64, 70)
    }
    t = new CanvasTexture(canvas)
    t.colorSpace = SRGBColorSpace
    textures.set(key, t)
  }
  return t
}

/** Flat text label (jersey number) lying in the local xy plane, facing +z. */
export function Label({ text, color = '#ffffff', p, r, size = 0.14 }: { text: string; color?: string; p: V3; r?: V3; size?: number }) {
  const map = useMemo(() => labelTexture(text, color), [text, color])
  return (
    <mesh position={p} rotation={r}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={map} transparent />
    </mesh>
  )
}
