// Holiday backdrops of the 3D Ludo board (the room's cosmetic `scene` setting): Vietnamese Lunar New
// Year (Tết), Christmas, Mid-Autumn (Trung thu), National Day (2/9), the Hùng Kings' Temple Festival,
// Women's Day (8/3 and 20/10) and Teachers' Day (20/11).
//
// Same rules as ./Backdrops: everything is procedural (canvas textures, primitive geometry), built
// once per module and shared, nothing takes pointer events, animations stop when the user prefers
// reduced motion and `lowPower` thins out particles. The camera sits on the +z side looking down at
// the board, so tall props stand behind it (negative z) or beside it, never in front.
import { useFrame } from '@react-three/fiber'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  type BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  type Group,
  IcosahedronGeometry,
  type Material,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SceneTheme } from '../scenes'
import { GlowPoints, Grove, noRaycast, pointsGeometry, Snowfall, treeRing } from './ambient'
import { canvasTexture, glowTexture, grainTexture, rng } from './Scenery'

export type HolidayTheme = 'tet' | 'noel' | 'trungthu' | 'quockhanh' | 'hungvuong' | 'phunu' | 'nhagiao'

const HOLIDAYS: ReadonlySet<SceneTheme> = new Set<SceneTheme>(['tet', 'noel', 'trungthu', 'quockhanh', 'hungvuong', 'phunu', 'nhagiao'])

export function isHoliday(theme: SceneTheme): theme is HolidayTheme {
  return HOLIDAYS.has(theme)
}

interface SceneProps {
  reducedMotion: boolean
  lowPower: boolean
}

/** Ground and set dressing for one of the holiday themes. */
export function Holiday({ theme, reducedMotion, lowPower }: SceneProps & { theme: HolidayTheme }) {
  const props = { reducedMotion, lowPower }
  switch (theme) {
    case 'tet':
      return <Tet {...props} />
    case 'noel':
      return <Christmas {...props} />
    case 'trungthu':
      return <MidAutumn {...props} />
    case 'quockhanh':
      return <NationalDay {...props} />
    case 'hungvuong':
      return <HungKings {...props} />
    case 'phunu':
      return <WomensDay {...props} />
    case 'nhagiao':
      return <TeachersDay {...props} />
  }
}

// --- shared caches and helpers ---------------------------------------------------------------

const cache = new Map<string, unknown>()

/** Builds a value once per module (textures, materials, geometries) and shares it afterwards. */
function once<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key) as T
}

function mat(color: string, glow = 0, roughness = 0.8, flat = false): MeshStandardMaterial {
  return once(`mat:${color}|${glow}|${roughness}|${flat}`, () => new MeshStandardMaterial({ color, roughness, flatShading: flat, emissive: glow ? color : '#000000', emissiveIntensity: glow }))
}

/** Merges geometries, converting indexed ones when the parts are mixed. */
function merged(parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts) ?? mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))) ?? parts[0]!
}

/** A non-square canvas texture with centred lines of text (signs, banners, the blackboard). */
function label(key: string, w: number, h: number, bg: string, fg: string, lines: readonly string[], px: number, border?: string, font = '"Times New Roman", serif'): CanvasTexture {
  return once(`label:${key}`, () => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      if (border) {
        ctx.strokeStyle = border
        ctx.lineWidth = Math.max(4, Math.min(w, h) * 0.05)
        const inset = ctx.lineWidth * 1.2
        ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2)
      }
      ctx.fillStyle = fg
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `bold ${px}px ${font}`
      lines.forEach((line, i) => ctx.fillText(line, w / 2, (h * (i + 0.5)) / lines.length, w * 0.86))
    }
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    tex.anisotropy = 4
    return tex
  })
}

function signMat(tex: CanvasTexture): MeshStandardMaterial {
  return once(`sign:${tex.id}`, () => new MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.3, roughness: 0.6, side: DoubleSide }))
}

function starShape(outer: number, inner: number): Shape {
  const s = new Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer
    const a = Math.PI / 2 + (i * Math.PI) / 5
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  s.closePath()
  return s
}

/** Heart outline with its point at (0, -w); used as a shape or as a hole. */
function heartPath<T extends Path>(p: T, w: number): T {
  p.moveTo(0, -w)
  p.bezierCurveTo(w * 1.45, -w * 0.1, w * 0.95, w * 1.15, 0, w * 0.45)
  p.bezierCurveTo(-w * 0.95, w * 1.15, -w * 1.45, -w * 0.1, 0, -w)
  return p
}

const starGeo = () => once('geo:star', () => new ExtrudeGeometry(starShape(0.8, 0.34), { depth: 0.22, bevelEnabled: false }).translate(0, 0, -0.11))
const heartGeo = () =>
  once('geo:heart', () => new ExtrudeGeometry(heartPath(new Shape(), 0.6), { depth: 0.3, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 3, curveSegments: 16 }).translate(0, 0, -0.15))

/** The national flag: a yellow five-pointed star on red, 3:2. */
function drawVietnamFlag(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#da251d'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#ffff00'
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? h * 0.115 : h * 0.3
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    ctx.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
}

/** Five-colour festival flag (cờ hội): nested bands around a yellow centre. */
function drawFestivalFlag(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const bands = ['#1b4fa0', '#f2f2f2', '#c8102e', '#1d8a3a', '#f2c230']
  bands.forEach((c, i) => {
    const inset = (Math.min(w, h) / 2) * (i / bands.length)
    ctx.fillStyle = c
    ctx.fillRect(inset, inset, w - inset * 2, h - inset * 2)
  })
}

function flagMat(kind: 'vn' | 'festival'): MeshStandardMaterial {
  return once(`flag:${kind}`, () => {
    const canvas = document.createElement('canvas')
    canvas.width = 192
    canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (ctx) (kind === 'vn' ? drawVietnamFlag : drawFestivalFlag)(ctx, 192, 128)
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    return new MeshStandardMaterial({ map: tex, roughness: 0.75, side: DoubleSide })
  })
}

// --- shared props ----------------------------------------------------------------------------

/** Ground disc, the mound the board stands on and an optional carpet ring around it. */
function Ground({ material, carpet }: { material: Material; carpet?: string }) {
  return (
    <group>
      <mesh position={[0, -0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} material={material} receiveShadow raycast={noRaycast}>
        <circleGeometry args={[70, 64]} />
      </mesh>
      <mesh position={[0, -0.2, 0]} material={material} receiveShadow raycast={noRaycast}>
        <cylinderGeometry args={[11.8, 13.2, 0.4, 48]} />
      </mesh>
      {carpet && (
        <mesh position={[0, -0.09, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat(carpet, 0, 0.95)} receiveShadow raycast={noRaycast}>
          <ringGeometry args={[13.1, 16, 64]} />
        </mesh>
      )}
    </group>
  )
}

function groundMat(seed: number, base: string, dark: string, light: string, repeat = 12): MeshStandardMaterial {
  return once(`ground:${seed}`, () => {
    const map = grainTexture(seed, base, dark, light)
    map.repeat.set(repeat, repeat)
    return new MeshStandardMaterial({ map, roughness: 0.95 })
  })
}

const FW_PERIOD = 3.4
const FW_LAUNCH = 0.6

/** Firework shells rising and bursting over the horizon, staggered so the sky is never empty. */
function Fireworks({ reducedMotion, lowPower, colors, seed }: SceneProps & { colors: readonly string[]; seed: number }) {
  const bursts = lowPower ? 4 : 7
  const per = lowPower ? 60 : 110
  const sim = useMemo(() => {
    const n = bursts * per
    const rand = rng(seed)
    const dirs = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const u = rand() * 2 - 1
      const a = rand() * Math.PI * 2
      const s = Math.sqrt(1 - u * u)
      const k = 0.8 + rand() * 0.25
      dirs[i * 3] = s * Math.cos(a) * k
      dirs[i * 3 + 1] = u * k
      dirs[i * 3 + 2] = s * Math.sin(a) * k
    }
    const palette = colors.map((c) => new Color(c))
    const geometry = pointsGeometry(new Float32Array(n * 3), new Float32Array(n * 3))
    const step = (t: number) => {
      const pos = geometry.getAttribute('position') as BufferAttribute
      const col = geometry.getAttribute('color') as BufferAttribute
      const p = pos.array as Float32Array
      const c = col.array as Float32Array
      for (let b = 0; b < bursts; b++) {
        const local = t + (b * FW_PERIOD) / bursts
        const cycle = Math.floor(local / FW_PERIOD)
        const age = local - cycle * FW_PERIOD
        const r = rng(seed * 7919 + b * 104729 + cycle * 31)
        const cx = (r() - 0.5) * 64
        const cy = 5 + r() * 7
        const cz = -32 - r() * 18
        const tint = palette[Math.floor(r() * palette.length)]!
        const a = age - FW_LAUNCH
        const spread = 6.5 * (1 - Math.exp(-a * 2.6))
        const fade = Math.max(0, 1 - a / (FW_PERIOD - FW_LAUNCH)) ** 2
        for (let i = 0; i < per; i++) {
          const k = (b * per + i) * 3
          if (a < 0) {
            // the rising shell: every spark rides the rocket, only one is lit
            p[k] = cx
            p[k + 1] = cy + a * 20
            p[k + 2] = cz
            const lit = i === 0 ? 0.8 : 0
            c[k] = lit
            c[k + 1] = lit * 0.85
            c[k + 2] = lit * 0.6
          } else {
            p[k] = cx + dirs[k]! * spread
            p[k + 1] = cy + dirs[k + 1]! * spread - a * a * 0.8
            p[k + 2] = cz + dirs[k + 2]! * spread
            c[k] = tint.r * fade
            c[k + 1] = tint.g * fade
            c[k + 2] = tint.b * fade
          }
        }
      }
      pos.needsUpdate = true
      col.needsUpdate = true
    }
    return { geometry, step }
  }, [bursts, per, seed, colors])
  useEffect(() => () => sim.geometry.dispose(), [sim])
  useLayoutEffect(() => sim.step(1.6), [sim]) // a frozen frame of open bursts when motion is reduced
  useFrame(({ clock }) => {
    if (!reducedMotion) sim.step(clock.elapsedTime)
  })
  return <GlowPoints geometry={sim.geometry} size={lowPower ? 1.1 : 0.9} />
}

type LanternSpec = readonly [x: number, y: number, z: number, scale: number, color: string]

/** Lanterns hanging from a hook (the group origin), swaying gently: round red ones or star lanterns. */
function Lanterns({ items, kind, reducedMotion }: { items: readonly LanternSpec[]; kind: 'round' | 'star'; reducedMotion: boolean }) {
  const refs = useRef<(Group | null)[]>([])
  useFrame(({ clock }) => {
    if (reducedMotion) return
    const t = clock.elapsedTime
    refs.current.forEach((g, i) => {
      if (!g) return
      g.rotation.z = Math.sin(t * 1.3 + i * 1.7) * 0.09
      g.rotation.x = Math.cos(t * 1.1 + i) * 0.05
    })
  })
  const gold = mat('#e8b53a', 0.2, 0.4)
  const g = once('geo:lantern', () => ({
    cord: new CylinderGeometry(0.02, 0.02, 1, 4).translate(0, -0.5, 0),
    body: new SphereGeometry(0.7, 16, 12).scale(1, 0.85, 1).translate(0, -1.6, 0),
    caps: merged([new CylinderGeometry(0.36, 0.36, 0.14, 12).translate(0, -1.02, 0), new CylinderGeometry(0.36, 0.36, 0.14, 12).translate(0, -2.18, 0)]),
    tassel: new ConeGeometry(0.14, 0.55, 8).rotateX(Math.PI).translate(0, -2.5, 0),
    star: starGeo().clone().translate(0, -1.75, 0),
  }))
  return (
    <group>
      {items.map(([x, y, z, s, color], i) => (
        <group key={`${x}|${y}|${z}`} ref={(el) => void (refs.current[i] = el)} position={[x, y, z]} scale={s}>
          <mesh geometry={g.cord} material={gold} raycast={noRaycast} />
          {kind === 'round' ? (
            <>
              <mesh geometry={g.body} material={mat(color, 0.9, 0.6)} raycast={noRaycast} />
              <mesh geometry={g.caps} material={gold} raycast={noRaycast} />
              <mesh geometry={g.tassel} material={gold} raycast={noRaycast} />
            </>
          ) : (
            <mesh geometry={g.star} material={mat(color, 0.9, 0.6)} raycast={noRaycast} />
          )}
          <sprite position={[0, -1.65, 0]} scale={[3.4, 3.4, 1]} raycast={noRaycast}>
            <spriteMaterial map={glowTexture()} color={color} transparent opacity={0.55} depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
          </sprite>
        </group>
      ))}
    </group>
  )
}

/** A festival gate behind the board: two pillars, a crossbeam, a hanging sign and optional banners. */
function Gate({ sign, pillar, beam, banners }: { sign: CanvasTexture; pillar: Material; beam: Material; banners?: readonly [CanvasTexture, CanvasTexture] }) {
  const half = 9
  const height = 8
  return (
    <group position={[0, -0.1, GATE_Z]}>
      {[-half, half].map((x) => (
        <mesh key={x} position={[x, height / 2, 0]} material={pillar} castShadow raycast={noRaycast}>
          <boxGeometry args={[0.8, height, 0.8]} />
        </mesh>
      ))}
      <mesh position={[0, height + 0.3, 0]} material={beam} castShadow raycast={noRaycast}>
        <boxGeometry args={[half * 2 + 2.4, 0.6, 1]} />
      </mesh>
      <mesh position={[0, height - 0.75, 0.1]} material={signMat(sign)} raycast={noRaycast}>
        <planeGeometry args={[11.6, 1.5]} />
      </mesh>
      {banners?.map((tex, i) => (
        <mesh key={tex.id} position={[(i ? 1 : -1) * half, height * 0.47, 0.42]} material={signMat(tex)} raycast={noRaycast}>
          <planeGeometry args={[0.7, height * 0.62]} />
        </mesh>
      ))}
    </group>
  )
}

const GATE_Z = -13

/** Lantern hooks under a Gate: two under the beam, three under the sign (world x, y). */
const GATE_HOOKS: ReadonlyArray<readonly [number, number]> = [
  [-7.4, 7.9],
  [7.4, 7.9],
  [-4, 6.4],
  [0, 6.4],
  [4, 6.4],
]

const gateLanterns = (color: (i: number) => string): LanternSpec[] => GATE_HOOKS.map(([x, y], i) => [x, y, GATE_Z, 1, color(i)])

type FlagSpec = readonly [x: number, z: number, height: number]

/** Flags on poles, all waving with one shared cloth geometry. */
function Flags({ poles, kind, reducedMotion }: { poles: readonly FlagSpec[]; kind: 'vn' | 'festival'; reducedMotion: boolean }) {
  const cloth = useMemo(() => new PlaneGeometry(2.4, 1.6, 16, 4).translate(1.25, 0, 0), [])
  const rest = useMemo(() => Float32Array.from(cloth.getAttribute('position').array), [cloth])
  useEffect(() => () => cloth.dispose(), [cloth])
  useFrame(({ clock }) => {
    if (reducedMotion) return
    const pos = cloth.getAttribute('position') as BufferAttribute
    const arr = pos.array as Float32Array
    const t = clock.elapsedTime
    for (let i = 0; i < arr.length; i += 3) {
      const x = rest[i]!
      arr[i + 2] = Math.sin(x * 2.4 - t * 4.2) * 0.16 * (x / 2.4)
    }
    pos.needsUpdate = true
    cloth.computeVertexNormals()
  })
  const pole = mat('#d9d4c8', 0, 0.4)
  const gold = mat('#e8b53a', 0.2, 0.4)
  return (
    <group>
      {poles.map(([x, z, h]) => (
        <group key={`${x}|${z}`} position={[x, -0.1, z]}>
          <mesh position={[0, h / 2, 0]} material={pole} castShadow raycast={noRaycast}>
            <cylinderGeometry args={[0.06, 0.08, h, 6]} />
          </mesh>
          <mesh position={[0, h + 0.1, 0]} material={gold} raycast={noRaycast}>
            <sphereGeometry args={[0.14, 10, 8]} />
          </mesh>
          {/* the cloth flies toward the board */}
          <mesh geometry={cloth} position={[0, h - 0.9, 0]} rotation={[0, x > 0 ? Math.PI : 0, 0]} material={flagMat(kind)} castShadow raycast={noRaycast} />
        </group>
      ))}
    </group>
  )
}

type GiftSpec = readonly [x: number, z: number, size: number, color: string, ribbon: string, turn: number]

/** Wrapped boxes (or bánh chưng: green leaves tied with bamboo string). */
function Gifts({ items, base = -0.1 }: { items: readonly GiftSpec[]; base?: number }) {
  return (
    <group>
      {items.map(([x, z, s, color, ribbon, turn]) => (
        <group key={`${x}|${z}`} position={[x, base + s / 2, z]} rotation={[0, turn, 0]}>
          <mesh material={mat(color, 0, 0.7)} castShadow receiveShadow raycast={noRaycast}>
            <boxGeometry args={[s, s, s]} />
          </mesh>
          <mesh material={mat(ribbon, 0.1, 0.5)} raycast={noRaycast}>
            <boxGeometry args={[s * 1.02, s * 1.02, s * 0.14]} />
          </mesh>
          <mesh material={mat(ribbon, 0.1, 0.5)} raycast={noRaycast}>
            <boxGeometry args={[s * 0.14, s * 1.02, s * 1.02]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

type BalloonSpec = readonly [x: number, z: number, height: number, color: string]

/** Balloons tied to the ground, bobbing. Heart-shaped ones for Women's Day. */
function Balloons({ items, heart = false, reducedMotion }: { items: readonly BalloonSpec[]; heart?: boolean; reducedMotion: boolean }) {
  const refs = useRef<(Group | null)[]>([])
  useFrame(({ clock }) => {
    if (reducedMotion) return
    const t = clock.elapsedTime
    refs.current.forEach((g, i) => {
      const spec = items[i]
      if (!g || !spec) return
      g.position.y = spec[2] + Math.sin(t * 1.2 + i * 1.3) * 0.25
      g.rotation.y = Math.sin(t * 0.5 + i) * 0.3
    })
  })
  const ball = once('geo:balloon', () => new SphereGeometry(0.55, 16, 12).scale(1, 1.2, 1))
  const string = mat('#f4f4f4', 0, 0.6)
  return (
    <group>
      {items.map(([x, z, h, color], i) => (
        <group key={`${x}|${z}`} ref={(el) => void (refs.current[i] = el)} position={[x, h, z]}>
          <mesh geometry={heart ? heartGeo() : ball} material={mat(color, 0.25, 0.3)} castShadow raycast={noRaycast} />
          <mesh position={[0, -h / 2 - 0.6, 0]} material={string} raycast={noRaycast}>
            <cylinderGeometry args={[0.012, 0.012, h, 3]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Trunk plus a puffy crown: blossoming trees (peach, apricot) or plain leafy ones by crown colour. */
function treeParts() {
  return once('geo:tree', () => {
    const puff = (r: number, x: number, y: number, z: number) => new IcosahedronGeometry(r, 1).translate(x, y, z)
    return {
      trunk: new CylinderGeometry(0.16, 0.3, 2.4, 7).translate(0, 1.2, 0),
      crown: merged([puff(1.2, 0, 2.9, 0), puff(0.95, 0.95, 2.6, 0.3), puff(0.95, -0.85, 2.7, -0.35), puff(0.75, 0.2, 3.75, 0.3)]),
    }
  })
}

function TreeGrove({ seed, count, crown, bark = '#4a2f2a' }: { seed: number; count: number; crown: string; bark?: string }) {
  const p = treeParts()
  const trees = useMemo(() => treeRing(seed, count), [seed, count])
  return (
    <Grove
      trees={trees}
      parts={[
        [p.trunk, mat(bark, 0, 0.9)],
        [p.crown, mat(crown, 0, 0.8, true)],
      ]}
    />
  )
}

type PotSpec = readonly [x: number, z: number, scale: number]

/** Small trees in glazed pots by the board: a kumquat (green, orange fruit) unless `bloom` colours it. */
function PottedTrees({ items, bloom, pot = '#a3201c' }: { items: readonly PotSpec[]; bloom?: string; pot?: string }) {
  const g = once('geo:pot', () => {
    const rand = rng(29)
    const fruits: BufferGeometry[] = []
    while (fruits.length < 26) {
      const u = rand() * 2 - 1
      if (u < -0.35) continue
      const a = rand() * Math.PI * 2
      const s = Math.sqrt(1 - u * u)
      fruits.push(new SphereGeometry(0.11, 8, 6).translate(Math.cos(a) * s * 0.98, 1.9 + u * 0.98, Math.sin(a) * s * 0.98))
    }
    return {
      pot: new CylinderGeometry(0.72, 0.5, 0.9, 14).translate(0, 0.45, 0),
      rim: new CylinderGeometry(0.8, 0.8, 0.12, 14).translate(0, 0.9, 0),
      stem: new CylinderGeometry(0.07, 0.1, 1.2, 6).translate(0, 1.2, 0),
      bush: new IcosahedronGeometry(1, 1).translate(0, 1.9, 0),
      fruits: merged(fruits),
    }
  })
  return (
    <group>
      {items.map(([x, z, s]) => (
        <group key={`${x}|${z}`} position={[x, -0.1, z]} scale={s}>
          <mesh geometry={g.pot} material={mat(pot, 0, 0.35)} castShadow receiveShadow raycast={noRaycast} />
          <mesh geometry={g.rim} material={mat('#e8b53a', 0.15, 0.4)} raycast={noRaycast} />
          <mesh geometry={g.stem} material={mat('#4a2f2a', 0, 0.9)} raycast={noRaycast} />
          <mesh geometry={g.bush} material={bloom ? mat(bloom, 0.08, 0.8, true) : mat('#2f6b2a', 0, 0.8, true)} castShadow raycast={noRaycast} />
          {!bloom && <mesh geometry={g.fruits} material={mat('#ff8a1a', 0.25, 0.4)} raycast={noRaycast} />}
        </group>
      ))}
    </group>
  )
}

/** A low wooden table beside the board; its children sit on the table top. */
function SideTable({ x, z, children }: { x: number; z: number; children?: ReactNode }) {
  const wood = mat('#6b3a1f', 0, 0.7)
  return (
    <group position={[x, -0.1, z]}>
      <mesh position={[0, 0.9, 0]} material={wood} castShadow receiveShadow raycast={noRaycast}>
        <boxGeometry args={[3, 0.18, 1.8]} />
      </mesh>
      {TABLE_LEGS.map(([lx, lz]) => (
        <mesh key={`${lx}|${lz}`} position={[lx, 0.42, lz]} material={wood} raycast={noRaycast}>
          <boxGeometry args={[0.14, 0.84, 0.14]} />
        </mesh>
      ))}
      <group position={[0, 1, 0]}>{children}</group>
    </group>
  )
}

const TABLE_LEGS: ReadonlyArray<readonly [number, number]> = [
  [-1.3, -0.7],
  [1.3, -0.7],
  [-1.3, 0.7],
  [1.3, 0.7],
]

/** The moon over the horizon, with a soft halo. */
function Moon({ x, y, z, radius, color }: { x: number; y: number; z: number; radius: number; color: string }) {
  return (
    <group position={[x, y, z]}>
      <sprite scale={[radius * 7, radius * 7, 1]} raycast={noRaycast}>
        <spriteMaterial map={glowTexture()} color={color} transparent opacity={0.8} depthWrite={false} blending={AdditiveBlending} fog={false} toneMapped={false} />
      </sprite>
      <mesh position={[0, 0, 0.5]} raycast={noRaycast}>
        <circleGeometry args={[radius, 48]} />
        <meshBasicMaterial color={color} fog={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

// --- Tết (Lunar New Year) --------------------------------------------------------------------

const TET_FIREWORKS = ['#ff3b30', '#ffd23a', '#ff7ad9', '#7ad7ff', '#ffffff', '#7dff7a']
const TET_LANTERNS = gateLanterns(() => '#e3171e')
const TET_KUMQUATS: readonly PotSpec[] = [
  [-12.4, -8.6, 1.2],
  [12.4, -8.6, 1.2],
]
const TET_MAI: readonly PotSpec[] = [[-13.2, -2, 1.1]]
const TET_DAO: readonly PotSpec[] = [[13.2, -2, 1.1]]
const BANH_CHUNG: readonly GiftSpec[] = [
  [-12.8, 3.2, 0.9, '#3f7a2e', '#d8c79a', 0.2],
  [-11.6, 3.6, 0.9, '#3f7a2e', '#d8c79a', -0.3],
  [-12.2, 4.6, 0.9, '#3f7a2e', '#d8c79a', 0.6],
]
const LI_XI: readonly GiftSpec[] = [
  [12.2, 3.4, 0.55, '#c8102e', '#ffd23a', 0.3],
  [12.9, 4.3, 0.45, '#c8102e', '#ffd23a', -0.4],
]

/** New Year's Eve in a red courtyard: a gate wishing a happy new year, red lanterns, peach and
 *  apricot blossoms, kumquat pots, bánh chưng, fireworks and drifting petals. */
function Tet({ reducedMotion, lowPower }: SceneProps) {
  const sign = label('tet-sign', 1024, 132, '#b3121b', '#ffd23a', ['CHÚC MỪNG NĂM MỚI'], 92, '#ffd23a')
  const left = label('tet-left', 96, 512, '#b3121b', '#ffd23a', ['An', 'Khang'], 50, '#ffd23a')
  const right = label('tet-right', 96, 512, '#b3121b', '#ffd23a', ['Thịnh', 'Vượng'], 38, '#ffd23a')
  return (
    <group>
      <Ground material={groundMat(301, '#8a3a2a', '#5e2318', '#a8523c', 16)} carpet="#b3121b" />
      <TreeGrove seed={311} count={16} crown="#f59ab8" />
      <TreeGrove seed={313} count={16} crown="#ffd23a" />
      <Gate sign={sign} banners={[left, right]} pillar={mat('#9e1a1a', 0, 0.5)} beam={mat('#7a1010', 0, 0.5)} />
      <Lanterns items={TET_LANTERNS} kind="round" reducedMotion={reducedMotion} />
      <PottedTrees items={TET_KUMQUATS} />
      <PottedTrees items={TET_MAI} bloom="#ffd23a" pot="#1d4f9a" />
      <PottedTrees items={TET_DAO} bloom="#f59ab8" pot="#1d4f9a" />
      <Gifts items={BANH_CHUNG} />
      <Gifts items={LI_XI} />
      <Fireworks reducedMotion={reducedMotion} lowPower={lowPower} colors={TET_FIREWORKS} seed={17} />
      <Snowfall reducedMotion={reducedMotion} lowPower={lowPower} color="#ff9cc4" size={0.28} density={0.35} />
      <Snowfall reducedMotion={reducedMotion} lowPower={lowPower} color="#ffd23a" size={0.28} density={0.35} seed={14} />
    </group>
  )
}

// --- Christmas -------------------------------------------------------------------------------

const ORNAMENT_COLORS = ['#e0242b', '#ffd23a', '#3a7bff', '#ff7ad9']
const CHRISTMAS_GIFTS: readonly GiftSpec[] = [
  [-9.6, -8.4, 0.9, '#c8102e', '#ffd23a', 0.3],
  [-13.4, -7.6, 1.1, '#1d6b3a', '#f2f2f2', -0.4],
  [-12.6, -5.8, 0.7, '#3a5bd8', '#ffd23a', 0.8],
  [-10.6, -6.6, 0.6, '#f2f2f2', '#c8102e', 0.1],
  [12.6, 3.2, 0.8, '#c8102e', '#f2f2f2', 0.5],
]

function christmasTreeParts() {
  return once('geo:xmas', () => {
    const rand = rng(53)
    const ornaments = ORNAMENT_COLORS.map(() => [] as BufferGeometry[])
    for (let i = 0; i < 44; i++) {
      const y = 1.4 + rand() * 7
      const r = Math.max(0.3, ((9.6 - y) / 8.2) * 2.7)
      const a = rand() * Math.PI * 2
      ornaments[i % ORNAMENT_COLORS.length]!.push(new SphereGeometry(0.2, 10, 8).translate(Math.cos(a) * r, y, Math.sin(a) * r))
    }
    // a spiral string of lights around the tree
    const count = 90
    const lights = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const tint = new Color()
    for (let i = 0; i < count; i++) {
      const f = i / count
      const y = 1.2 + f * 8
      const r = ((9.8 - y) / 8.4) * 2.9
      const a = f * Math.PI * 12
      lights.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3)
      tint.set(ORNAMENT_COLORS[i % ORNAMENT_COLORS.length]!)
      colors.set([tint.r, tint.g, tint.b], i * 3)
    }
    return {
      trunk: new CylinderGeometry(0.4, 0.5, 1.4, 8).translate(0, 0.7, 0),
      foliage: merged([0, 1, 2, 3].map((i) => new ConeGeometry(3 - i * 0.62, 3, 12).translate(0, 2.4 + i * 1.75, 0))),
      ornaments: ornaments.map(merged),
      lights: pointsGeometry(lights, colors),
      star: starGeo().clone().scale(0.9, 0.9, 0.9).translate(0, 10, 0),
    }
  })
}

function ChristmasTree({ x, z, reducedMotion }: { x: number; z: number; reducedMotion: boolean }) {
  const p = christmasTreeParts()
  const star = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (reducedMotion || !star.current) return
    star.current.rotation.y = clock.elapsedTime * 0.8
  })
  return (
    <group position={[x, -0.1, z]}>
      <mesh geometry={p.trunk} material={mat('#4a2f1f', 0, 0.9)} raycast={noRaycast} />
      <mesh geometry={p.foliage} material={mat('#1d5a36', 0, 0.85, true)} castShadow raycast={noRaycast} />
      {p.ornaments.map((geo, i) => (
        <mesh key={ORNAMENT_COLORS[i]} geometry={geo} material={mat(ORNAMENT_COLORS[i]!, 0.35, 0.25)} raycast={noRaycast} />
      ))}
      <GlowPoints geometry={p.lights} size={0.45} />
      <group ref={star}>
        <mesh geometry={p.star} material={mat('#ffd23a', 1.2, 0.3)} raycast={noRaycast} />
      </group>
      <sprite position={[0, 10, 0]} scale={[3.6, 3.6, 1]} raycast={noRaycast}>
        <spriteMaterial map={glowTexture()} color="#ffd23a" transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
      </sprite>
    </group>
  )
}

function pineParts() {
  return once('geo:pine', () => ({
    trunk: new CylinderGeometry(0.2, 0.26, 0.9, 7).translate(0, 0.45, 0),
    foliage: merged([0, 1, 2].map((i) => new ConeGeometry(1.5 - i * 0.38, 1.7, 9).translate(0, 1.3 + i * 0.95, 0))),
    caps: merged([0, 1, 2].map((i) => new ConeGeometry(0.95 - i * 0.25, 0.75, 9).translate(0, 1.85 + i * 0.95, 0))),
  }))
}

const PINES = treeRing(331, 30)

/** A snowy night with a decorated Christmas tree, presents, a pine forest and falling snow. */
function Christmas({ reducedMotion, lowPower }: SceneProps) {
  const p = pineParts()
  const sign = label('noel-sign', 512, 160, '#6b3a1f', '#fff6e0', ['Giáng sinh an lành'], 60, '#e8c08a')
  return (
    <group>
      <Ground material={groundMat(321, '#eef3f8', '#c3d2e0', '#ffffff')} />
      <Grove
        trees={PINES}
        parts={[
          [p.trunk, mat('#4a2f1f', 0, 0.9)],
          [p.foliage, mat('#1f4d36', 0, 0.85, true)],
          [p.caps, mat('#f7fbff', 0, 0.8, true)],
        ]}
      />
      <ChristmasTree x={-12} z={-10.5} reducedMotion={reducedMotion} />
      <Gifts items={CHRISTMAS_GIFTS} />
      {/* a wooden signpost on the right */}
      <group position={[12.4, -0.1, -8.4]} rotation={[0, -0.4, 0]}>
        <mesh position={[0, 1.4, 0]} material={mat('#5a341c', 0, 0.9)} raycast={noRaycast}>
          <boxGeometry args={[0.22, 2.8, 0.22]} />
        </mesh>
        <mesh position={[0, 2.6, 0.13]} material={signMat(sign)} raycast={noRaycast}>
          <planeGeometry args={[3.2, 1]} />
        </mesh>
      </group>
      <Moon x={18} y={12} z={-78} radius={3.2} color="#eef4ff" />
      <Snowfall reducedMotion={reducedMotion} lowPower={lowPower} />
    </group>
  )
}

// --- Mid-Autumn (Trung thu) ------------------------------------------------------------------

const STAR_COLORS = ['#ff3b30', '#ffd23a', '#ff7a1a', '#ff5ab4', '#4ad0ff']
const STAR_HANGING = gateLanterns((i) => STAR_COLORS[i % STAR_COLORS.length]!)
/** Star lanterns carried on sticks around the board (x, z, stick height). */
const STAKES: ReadonlyArray<readonly [number, number, number]> = [
  [-12.6, -5, 2.6],
  [-13.4, 0.5, 2.2],
  [12.6, -5, 2.4],
  [13.4, 0.5, 2.8],
  [-11, -9.5, 3],
  [11, -9.5, 2.6],
]
const STAR_CARRIED: LanternSpec[] = STAKES.map(([x, z, h], i) => [x, h + 1.4, z, 0.9, STAR_COLORS[(i + 2) % STAR_COLORS.length]!])
const MOONCAKES: ReadonlyArray<readonly [number, number]> = [
  [-0.45, -0.2],
  [0.45, -0.2],
  [0, 0.4],
]

/** A full moon over a village green: a gate hung with star lanterns, star lanterns on sticks around
 *  the board, a tray of mooncakes and a pomelo. */
function MidAutumn({ reducedMotion }: SceneProps) {
  const sign = label('trungthu-sign', 1024, 132, '#c8102e', '#ffe08a', ['VUI TẾT TRUNG THU'], 92, '#ffe08a')
  const cake = once('geo:mooncake', () => new CylinderGeometry(0.42, 0.42, 0.26, 14))
  return (
    <group>
      <Ground material={groundMat(331, '#3c5a2c', '#2a4220', '#5a7a3c')} />
      <TreeGrove seed={341} count={22} crown="#2c5a2a" bark="#3a2a1f" />
      <Gate sign={sign} pillar={mat('#7a4a22', 0, 0.8)} beam={mat('#5a3418', 0, 0.8)} />
      <Lanterns items={STAR_HANGING} kind="star" reducedMotion={reducedMotion} />
      {STAKES.map(([x, z, h]) => (
        <mesh key={`${x}|${z}`} position={[x, h / 2, z]} material={mat('#c9a46a', 0, 0.8)} raycast={noRaycast}>
          <cylinderGeometry args={[0.04, 0.05, h + 0.4, 5]} />
        </mesh>
      ))}
      <Lanterns items={STAR_CARRIED} kind="star" reducedMotion={reducedMotion} />
      <SideTable x={12.2} z={3.6}>
        <mesh position={[0, 0.05, 0]} material={mat('#e8e0d0', 0, 0.3)} raycast={noRaycast}>
          <cylinderGeometry args={[1.1, 0.9, 0.1, 24]} />
        </mesh>
        {MOONCAKES.map(([cx, cz]) => (
          <mesh key={`${cx}|${cz}`} geometry={cake} position={[cx, 0.23, cz]} material={mat('#c98a3a', 0, 0.55)} castShadow raycast={noRaycast} />
        ))}
        {/* a pomelo */}
        <mesh position={[-1.05, 0.5, 0.45]} material={mat('#8fbf3a', 0, 0.6)} castShadow raycast={noRaycast}>
          <sphereGeometry args={[0.45, 16, 12]} />
        </mesh>
      </SideTable>
      <Moon x={-10} y={10} z={-80} radius={6} color="#ffe7a8" />
    </group>
  )
}

// --- National Day (2/9) ----------------------------------------------------------------------

const NATIONAL_FIREWORKS = ['#ff3b30', '#ffdf3a', '#ffffff', '#ff7a1a']
const NATIONAL_LANTERNS = gateLanterns(() => '#e3171e')
const NATIONAL_FLAGS: readonly FlagSpec[] = [-1, 1].flatMap((side) => [-11, -6, -1, 4].map((z) => [side * 13.8, z, 5.5] as const))

/** A plaza on National Day night: rows of national flags, a red gate and red and gold fireworks. */
function NationalDay({ reducedMotion, lowPower }: SceneProps) {
  const sign = label('quockhanh-sign', 1024, 132, '#c8102e', '#ffdf3a', ['MỪNG QUỐC KHÁNH 2/9'], 92, '#ffdf3a')
  const left = label('quockhanh-left', 96, 512, '#c8102e', '#ffdf3a', ['Độc', 'lập'], 46, '#ffdf3a')
  const right = label('quockhanh-right', 96, 512, '#c8102e', '#ffdf3a', ['Tự', 'do'], 46, '#ffdf3a')
  return (
    <group>
      <Ground material={groundMat(351, '#9a958c', '#6f6b64', '#bdb8ae', 18)} carpet="#b3121b" />
      <Gate sign={sign} banners={[left, right]} pillar={mat('#b3121b', 0, 0.5)} beam={mat('#8a0e14', 0, 0.5)} />
      <Lanterns items={NATIONAL_LANTERNS} kind="round" reducedMotion={reducedMotion} />
      <Flags poles={NATIONAL_FLAGS} kind="vn" reducedMotion={reducedMotion} />
      <Fireworks reducedMotion={reducedMotion} lowPower={lowPower} colors={NATIONAL_FIREWORKS} seed={29} />
    </group>
  )
}

// --- Hùng Kings' Temple Festival (10/3 lunar) ------------------------------------------------

const FESTIVAL_FLAGS: readonly FlagSpec[] = [
  [-13.6, -9, 5],
  [-14.2, -3, 4.6],
  [-14, 3, 4.2],
  [13.6, -9, 5],
  [14.2, -3, 4.6],
  [14, 3, 4.2],
]
/** Green hills on the horizon (x, z, radius, height). */
const HILLS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-34, -50, 14, 12],
  [-8, -62, 20, 17],
  [22, -54, 16, 13],
  [44, -36, 12, 9],
  [-50, -28, 12, 8],
]
const OFFERINGS: readonly GiftSpec[] = [
  [-0.6, 0, 0.6, '#3f7a2e', '#d8c79a', 0.2],
  [0.2, -0.2, 0.6, '#3f7a2e', '#d8c79a', -0.3],
]
/** Bánh giầy on the offering table (x, z). */
const BANH_GIAY: ReadonlyArray<readonly [number, number]> = [
  [0.9, 0.3],
  [1.2, -0.3],
]

/** The bronze drum's top face: concentric bands around a many-rayed sun. */
function drumMaterials() {
  return once('mat:drum', () => {
    const top = canvasTexture(256, (ctx, s) => {
      const c = s / 2
      ctx.fillStyle = '#9a7a3a'
      ctx.fillRect(0, 0, s, s)
      ctx.strokeStyle = '#5e4a1f'
      for (let r = 20; r < c; r += 12) {
        ctx.lineWidth = r % 24 ? 2 : 4
        ctx.beginPath()
        ctx.arc(c, c, r, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.fillStyle = '#d8b25a'
      ctx.beginPath()
      for (let i = 0; i < 28; i++) {
        const r = i % 2 ? 9 : 30
        const a = (i * Math.PI) / 14
        ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r)
      }
      ctx.closePath()
      ctx.fill()
    })
    const side = new MeshStandardMaterial({ color: '#8a6a2a', roughness: 0.45, metalness: 0.6 })
    // CylinderGeometry groups: side, top cap, bottom cap
    return [side, new MeshStandardMaterial({ map: top, roughness: 0.45, metalness: 0.5 }), side]
  })
}

/** A spring festival at the foot of the hills: a wooden gate, five-colour festival flags, a bronze
 *  drum and an offering table with bánh chưng and bánh giầy. */
function HungKings({ reducedMotion }: SceneProps) {
  const sign = label('hungvuong-sign', 1024, 132, '#7a1010', '#ffd23a', ['GIỖ TỔ HÙNG VƯƠNG · 10/3'], 84, '#ffd23a')
  return (
    <group>
      <Ground material={groundMat(361, '#6f9a4a', '#4f7a35', '#8fbf5a')} />
      <TreeGrove seed={361} count={26} crown="#3f7a2e" bark="#4a2f1f" />
      {HILLS.map(([x, z, r, h]) => (
        <mesh key={`${x}|${z}`} position={[x, h / 2 - 0.5, z]} material={mat('#4f7a45', 0, 0.95, true)} raycast={noRaycast}>
          <coneGeometry args={[r, h, 10]} />
        </mesh>
      ))}
      <Gate sign={sign} pillar={mat('#7a4a22', 0, 0.8)} beam={mat('#5a3418', 0, 0.8)} />
      <Flags poles={FESTIVAL_FLAGS} kind="festival" reducedMotion={reducedMotion} />
      <mesh position={[-11.8, 0.65, -6.6]} material={drumMaterials()} castShadow receiveShadow raycast={noRaycast}>
        <cylinderGeometry args={[1.5, 1.3, 1.5, 32]} />
      </mesh>
      <SideTable x={12.2} z={3.4}>
        <Gifts items={OFFERINGS} base={0} />
        {BANH_GIAY.map(([x, z]) => (
          <mesh key={x} position={[x, 0.08, z]} material={mat('#f4f0e6', 0, 0.6)} raycast={noRaycast}>
            <cylinderGeometry args={[0.3, 0.3, 0.12, 16]} />
          </mesh>
        ))}
      </SideTable>
    </group>
  )
}

// --- Women's Day (8/3 and 20/10) -------------------------------------------------------------

const HEART_BALLOONS: readonly BalloonSpec[] = [
  [-12.2, -8.8, 5.2, '#ff3b6b'],
  [-13.4, -6.2, 4.4, '#ff7ab0'],
  [-11.4, -4.6, 3.8, '#ff5a8a'],
  [12.2, -8.8, 5, '#ff5a8a'],
  [13.4, -6.2, 4.2, '#ff3b6b'],
  [11.6, -4.4, 3.6, '#ff9cc4'],
]
const ROSE_BUSHES: readonly PotSpec[] = [
  [-13.2, 1.6, 1.1],
  [13.2, 1.6, 1.1],
  [-12.4, 4.6, 0.9],
  [12.4, 4.6, 0.9],
]
const WOMENS_GIFTS: readonly GiftSpec[] = [[11.8, -1.6, 0.8, '#ff7ab0', '#ffffff', 0.4]]

/** A rose garden with a big heart arch, heart balloons, roses in pots and falling petals. */
function WomensDay({ reducedMotion, lowPower }: SceneProps) {
  const sign = label('phunu-sign', 1024, 160, '#ffffff', '#d6336c', ['Chúc mừng ngày Phụ nữ'], 92, '#ff7ab0')
  const arch = once('geo:heartarch', () => {
    const shape = heartPath(new Shape(), 6.5)
    shape.holes.push(heartPath(new Path(), 5.6))
    return new ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.2, bevelSegments: 3, curveSegments: 24 }).translate(0, 6.5, -0.3)
  })
  return (
    <group>
      <Ground material={groundMat(371, '#7fae5a', '#4f7d35', '#b5d98a', 14)} carpet="#f7b8cf" />
      <TreeGrove seed={371} count={22} crown="#f7a8c8" />
      <mesh geometry={arch} position={[0, -0.6, -14]} material={mat('#ff5a8a', 0.35, 0.35)} castShadow raycast={noRaycast} />
      <mesh position={[0, 4.6, -14]} material={signMat(sign)} raycast={noRaycast}>
        <planeGeometry args={[8.4, 1.3]} />
      </mesh>
      <Balloons items={HEART_BALLOONS} heart reducedMotion={reducedMotion} />
      <PottedTrees items={ROSE_BUSHES} bloom="#e0244a" pot="#f2f2f2" />
      <Gifts items={WOMENS_GIFTS} />
      <Snowfall reducedMotion={reducedMotion} lowPower={lowPower} color="#ff5a8a" size={0.3} density={0.5} />
    </group>
  )
}

// --- Teachers' Day (20/11) -------------------------------------------------------------------

const SCHOOL_BALLOONS: readonly BalloonSpec[] = [
  [-12.4, -9.4, 5.4, '#ff3b30'],
  [-13.2, -7.4, 4.6, '#ffd23a'],
  [-11.6, -6.4, 4, '#3a7bff'],
  [12.4, -9.4, 5.2, '#2fbf5a'],
  [13.2, -7.4, 4.4, '#ff7ad9'],
  [11.6, -6.4, 3.8, '#ff8a1a'],
]
const SCHOOL_FLOWERS: readonly PotSpec[] = [
  [-13.2, 2, 1],
  [-12.4, 4.8, 0.85],
]
/** Roses in the vase on the teacher's desk (x, z, colour). */
const VASE_ROSES: ReadonlyArray<readonly [number, number, string]> = [
  [-0.95, 0.15, '#e0244a'],
  [-0.65, -0.1, '#ff7ab0'],
  [-0.8, 0.05, '#ffd23a'],
]
const BOOKS = ['#c8102e', '#2a6bd8', '#2fbf5a']
const BOARD_LEGS = [-6.2, 6.2]

/** A schoolyard: a blackboard wishing the teachers well, balloons, flowers and the teacher's desk
 *  with a vase of roses and a stack of books. */
function TeachersDay({ reducedMotion }: SceneProps) {
  const board = label('nhagiao-board', 1024, 448, '#1f4a35', '#f4f4ee', ['Chúc mừng ngày', 'Nhà giáo Việt Nam 20/11', 'Tri ân thầy cô'], 76, '#7a4a22')
  const wood = mat('#7a4a22', 0, 0.75)
  return (
    <group>
      <Ground material={groundMat(381, '#b8604a', '#8a4232', '#d07a62', 20)} />
      <TreeGrove seed={381} count={24} crown="#3f8a3a" bark="#4a2f1f" />
      {/* the blackboard on two legs behind the board */}
      <group position={[0, -0.1, -13.5]}>
        {BOARD_LEGS.map((x) => (
          <mesh key={x} position={[x, 3.6, 0]} material={wood} castShadow raycast={noRaycast}>
            <boxGeometry args={[0.35, 7.2, 0.35]} />
          </mesh>
        ))}
        <mesh position={[0, 4.4, -0.05]} material={wood} castShadow raycast={noRaycast}>
          <boxGeometry args={[12.4, 5.6, 0.2]} />
        </mesh>
        <mesh position={[0, 4.4, 0.06]} material={signMat(board)} raycast={noRaycast}>
          <planeGeometry args={[11.8, 5.1]} />
        </mesh>
      </group>
      <Balloons items={SCHOOL_BALLOONS} reducedMotion={reducedMotion} />
      <PottedTrees items={SCHOOL_FLOWERS} bloom="#ffd23a" pot="#2a6bd8" />
      <SideTable x={12.2} z={3.2}>
        <mesh position={[-0.8, 0.35, 0]} material={mat('#dfe8f0', 0, 0.2)} castShadow raycast={noRaycast}>
          <cylinderGeometry args={[0.22, 0.3, 0.7, 14]} />
        </mesh>
        {VASE_ROSES.map(([x, z, c]) => (
          <mesh key={c} position={[x, 1.05, z]} material={mat(c, 0.1, 0.6, true)} raycast={noRaycast}>
            <icosahedronGeometry args={[0.2, 0]} />
          </mesh>
        ))}
        {BOOKS.map((c, i) => (
          <mesh key={c} position={[0.6, 0.08 + i * 0.16, 0]} rotation={[0, i * 0.25, 0]} material={mat(c, 0, 0.7)} castShadow raycast={noRaycast}>
            <boxGeometry args={[1, 0.15, 0.7]} />
          </mesh>
        ))}
      </SideTable>
    </group>
  )
}
