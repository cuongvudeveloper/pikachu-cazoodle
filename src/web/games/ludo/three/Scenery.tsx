// Static and ambient scenery of the 3D Ludo table: procedural textures (wood, paper, glow, water,
// sand), the environment/backdrop (wooden room or open sea, per the room's `scene` setting), the light rig, the board frame with its centre podium and the
// floating dust. Everything is generated at runtime from canvases, nothing is downloaded, and
// every texture/material/geometry is created once and shared.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Fog,
  MeshStandardMaterial,
  PMREMGenerator,
  RepeatWrapping,
  SRGBColorSpace,
  type PointLight,
  type Points,
  type Texture,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GRID, homeCell } from '../geometry'
import { Bx, glossMat } from './parts'

const HALF = GRID / 2
export const TOP = 0.3 // height of the board surface (shared with Board3D)
export const BRASS = '#d9a93a'
export const PARCHMENT = '#f3ead6'

/** Backdrop of the table, chosen by the room's `scene` setting (cosmetic only). */
export type SceneTheme = 'room' | 'sea'

export function sceneTheme(value: string | undefined): SceneTheme {
  return value === 'sea' ? 'sea' : 'room'
}

interface Palette {
  bg: [top: string, mid: string, bottom: string]
  fog: [color: string, near: number, far: number]
  hemi: [sky: string, ground: string, intensity: number]
  key: [color: string, intensity: number]
  fill: string
  rim: string
  dust: [color: string, opacity: number]
}

const PALETTES: Record<SceneTheme, Palette> = {
  room: {
    bg: ['#241017', '#3a1822', '#12070b'],
    fog: ['#3a1822', 34, 78],
    hemi: ['#ffe9cf', '#3a1c1c', 0.45],
    key: ['#fff0d8', 2.3],
    fill: '#a9c1ff',
    rim: '#ffb98a',
    dust: ['#ffe2b0', 0.5],
  },
  sea: {
    bg: ['#4f9fd8', '#bfe4f2', '#0e5a7e'],
    fog: ['#a8d8ec', 40, 95],
    hemi: ['#dff3ff', '#1d6a86', 0.6],
    key: ['#fff7e8', 2.5],
    fill: '#8fd3ff',
    rim: '#ffd6a0',
    dust: ['#f4fbff', 0.35],
  },
}

// --- procedural textures ---------------------------------------------------------------------

/** Small deterministic PRNG so textures look identical on every device and reload. */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void, repeat = false): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx, size)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  if (repeat) tex.wrapS = tex.wrapT = RepeatWrapping
  return tex
}

/** Horizontal wood grain with a few knots-like swirls; tiles seamlessly in x. */
function drawWood(ctx: CanvasRenderingContext2D, size: number, base: string, dark: string, light: string, seed: number): void {
  const rand = rng(seed)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 160; i++) {
    const y = rand() * size
    const amp = 1 + rand() * 5
    const phase = rand() * Math.PI * 2
    const freq = (1 + Math.floor(rand() * 3)) * ((Math.PI * 2) / size)
    ctx.strokeStyle = rand() > 0.45 ? dark : light
    ctx.globalAlpha = 0.04 + rand() * 0.12
    ctx.lineWidth = 0.6 + rand() * 2.2
    ctx.beginPath()
    for (let x = 0; x <= size; x += 8) {
      const yy = y + Math.sin(x * freq + phase) * amp
      if (x === 0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.stroke()
  }
  // broad plank bands for slight tonal variation
  for (let i = 0; i < 4; i++) {
    ctx.globalAlpha = 0.07
    ctx.fillStyle = i % 2 ? dark : light
    ctx.fillRect(0, (i * size) / 4, size, size / 4)
  }
  ctx.globalAlpha = 1
}

let woodH: CanvasTexture | null = null
let woodV: CanvasTexture | null = null
let tableWood: CanvasTexture | null = null
let paper: CanvasTexture | null = null
let glow: CanvasTexture | null = null
let water: CanvasTexture | null = null
let sand: CanvasTexture | null = null

function frameWood(vertical: boolean): CanvasTexture {
  if (!woodH) woodH = canvasTexture(512, (c, s) => drawWood(c, s, '#6b3a1f', '#2e1409', '#a8662f', 11), true)
  if (!vertical) return woodH
  if (!woodV) {
    woodV = woodH.clone()
    woodV.center.set(0.5, 0.5)
    woodV.rotation = Math.PI / 2
    woodV.needsUpdate = true
  }
  return woodV
}

function tableTexture(): CanvasTexture {
  if (!tableWood) {
    tableWood = canvasTexture(512, (c, s) => drawWood(c, s, '#3b1d16', '#190a07', '#6a3426', 29), true)
    tableWood.repeat.set(5, 5)
  }
  return tableWood
}

function paperTexture(): CanvasTexture {
  if (!paper) {
    paper = canvasTexture(512, (ctx, s) => {
      const rand = rng(7)
      ctx.fillStyle = PARCHMENT
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 5000; i++) {
        ctx.globalAlpha = 0.03 + rand() * 0.06
        ctx.fillStyle = rand() > 0.5 ? '#b89a62' : '#fffaf0'
        ctx.fillRect(rand() * s, rand() * s, 1 + rand() * 2, 1 + rand() * 2)
      }
      const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.15, s / 2, s / 2, s * 0.75)
      g.addColorStop(0, 'rgba(255,250,235,0.35)')
      g.addColorStop(1, 'rgba(120,85,40,0.28)')
      ctx.globalAlpha = 1
      ctx.fillStyle = g
      ctx.fillRect(0, 0, s, s)
    })
  }
  return paper
}

/** Soft round glow sprite used for highlights and dust (white, tinted by material colour). */
export function glowTexture(): CanvasTexture {
  if (!glow) {
    glow = canvasTexture(64, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.35, 'rgba(255,255,255,0.45)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, s, s)
    })
  }
  return glow
}

/** Deep blue water with light ripple crests; tiles seamlessly so it can scroll. */
function waterTexture(): CanvasTexture {
  if (!water) {
    water = canvasTexture(
      512,
      (ctx, s) => {
        const rand = rng(41)
        ctx.fillStyle = '#1679a6'
        ctx.fillRect(0, 0, s, s)
        for (let i = 0; i < 220; i++) {
          const x = rand() * s
          const y = rand() * s
          const w = 14 + rand() * 46
          ctx.globalAlpha = 0.08 + rand() * 0.22
          ctx.strokeStyle = rand() > 0.3 ? '#bfeaff' : '#0b4f73'
          ctx.lineWidth = 1 + rand() * 2.5
          // draw each crest at every wrap offset so the tile has no seams
          for (const dx of [-s, 0, s]) {
            for (const dy of [-s, 0, s]) {
              ctx.beginPath()
              ctx.moveTo(x + dx - w / 2, y + dy)
              ctx.quadraticCurveTo(x + dx, y + dy - 4 - rand() * 4, x + dx + w / 2, y + dy)
              ctx.stroke()
            }
          }
        }
        ctx.globalAlpha = 1
      },
      true,
    )
    water.repeat.set(14, 14)
  }
  return water
}

/** Warm sand with fine grains. */
function sandTexture(): CanvasTexture {
  if (!sand) {
    sand = canvasTexture(
      256,
      (ctx, s) => {
        const rand = rng(53)
        ctx.fillStyle = '#e8cf9a'
        ctx.fillRect(0, 0, s, s)
        for (let i = 0; i < 4000; i++) {
          ctx.globalAlpha = 0.05 + rand() * 0.12
          ctx.fillStyle = rand() > 0.5 ? '#b8935a' : '#fff4d8'
          ctx.fillRect(rand() * s, rand() * s, 1 + rand() * 1.5, 1 + rand() * 1.5)
        }
        ctx.globalAlpha = 1
      },
      true,
    )
    sand.repeat.set(4, 4)
  }
  return sand
}

function backdropTexture([top, mid, bottom]: Palette['bg']): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 8
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 256)
    g.addColorStop(0, top)
    g.addColorStop(0.45, mid)
    g.addColorStop(1, bottom)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 8, 256)
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

// --- shared materials ------------------------------------------------------------------------

let materialCache: {
  frameH: MeshStandardMaterial
  frameV: MeshStandardMaterial
  table: MeshStandardMaterial
  paper: MeshStandardMaterial
  water: MeshStandardMaterial
  sand: MeshStandardMaterial
} | null = null
function sceneryMaterials() {
  if (!materialCache) {
    materialCache = {
      frameH: new MeshStandardMaterial({ map: frameWood(false), roughness: 0.42, metalness: 0.05 }),
      frameV: new MeshStandardMaterial({ map: frameWood(true), roughness: 0.42, metalness: 0.05 }),
      table: new MeshStandardMaterial({ map: tableTexture(), roughness: 0.62, metalness: 0 }),
      paper: new MeshStandardMaterial({ map: paperTexture(), roughness: 0.88 }),
      water: new MeshStandardMaterial({ map: waterTexture(), roughness: 0.18, metalness: 0.15 }),
      sand: new MeshStandardMaterial({ map: sandTexture(), roughness: 0.95 }),
    }
  }
  return materialCache
}

// --- environment, backdrop, lights -----------------------------------------------------------

/**
 * Gradient backdrop, soft distance fog and a generated studio environment map that gives every
 * material believable reflections. All of it is created once per canvas and disposed on unmount.
 */
export function Atmosphere({ theme }: { theme: SceneTheme }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const [epoch, setEpoch] = useState(0)
  // A lost WebGL context drops the environment render target: rebuild it once the context is back.
  useEffect(() => {
    const dom = gl.domElement
    const onRestored = () => setEpoch((n) => n + 1)
    dom.addEventListener('webglcontextrestored', onRestored)
    return () => dom.removeEventListener('webglcontextrestored', onRestored)
  }, [gl])
  useEffect(() => {
    const p = PALETTES[theme]
    const bg = backdropTexture(p.bg)
    const pmrem = new PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const env = pmrem.fromScene(room, 0.04)
    scene.background = bg
    scene.environment = env.texture
    scene.environmentIntensity = 0.38
    scene.fog = new Fog(...p.fog)
    pmrem.dispose()
    return () => {
      scene.background = null
      scene.environment = null
      scene.fog = null
      bg.dispose()
      env.dispose()
      room.dispose()
    }
  }, [gl, scene, epoch, theme])
  return null
}

interface LightsProps {
  /** World position and colour of the seat whose turn it is (null when nobody is up). */
  active: { x: number; z: number; color: string } | null
  reducedMotion: boolean
  shadowSize: number
  /** Mount the shimmering seat light (skipped on low-power devices). */
  seatLight: boolean
  theme: SceneTheme
}

/** Key (warm, shadows) + fill (cool) + rim (back) rig, plus a gently shimmering light on the active seat. */
export function Lights({ active, reducedMotion, shadowSize, seatLight: withSeatLight, theme }: LightsProps) {
  const p = PALETTES[theme]
  const seatLight = useRef<PointLight>(null)
  useFrame(({ clock }) => {
    const l = seatLight.current
    if (!l) return
    const base = active ? 9 : 0
    l.intensity = active && !reducedMotion ? base + Math.sin(clock.elapsedTime * 2.4) * 2.2 : base
  })
  return (
    <>
      <hemisphereLight key={theme} args={p.hemi} />
      <directionalLight
        key={shadowSize}
        position={[6.5, 15, 9]}
        color={p.key[0]}
        intensity={p.key[1]}
        castShadow
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-camera-left={-11.5}
        shadow-camera-right={11.5}
        shadow-camera-top={11.5}
        shadow-camera-bottom={-11.5}
        shadow-camera-near={4}
        shadow-camera-far={34}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
      <directionalLight position={[-10, 7, 5]} color={p.fill} intensity={0.55} />
      <directionalLight position={[-3, 8, -13]} color={p.rim} intensity={1.0} />
      {withSeatLight && active && <pointLight ref={seatLight} position={[active?.x ?? 0, 2.4, active?.z ?? 0]} color={active?.color ?? '#ffffff'} intensity={0} distance={11} decay={2} />}
    </>
  )
}

// --- dust ------------------------------------------------------------------------------------

const DUST_SPREAD = 11

/** A few slow motes drifting in the key light. Static when motion is reduced. */
export function Dust({ count, reducedMotion, theme }: { count: number; reducedMotion: boolean; theme: SceneTheme }) {
  const [dustColor, dustOpacity] = PALETTES[theme].dust
  const points = useRef<Points>(null)
  const { geometry, seeds } = useMemo(() => {
    const rand = rng(99)
    const pos = new Float32Array(count * 3)
    const sd = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      sd[i * 4] = (rand() - 0.5) * DUST_SPREAD * 2
      sd[i * 4 + 1] = 0.6 + rand() * 5
      sd[i * 4 + 2] = (rand() - 0.5) * DUST_SPREAD * 2
      sd[i * 4 + 3] = rand() * Math.PI * 2
      pos[i * 3] = sd[i * 4]
      pos[i * 3 + 1] = sd[i * 4 + 1]
      pos[i * 3 + 2] = sd[i * 4 + 2]
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(pos, 3))
    return { geometry: geo, seeds: sd }
  }, [count])
  useEffect(() => () => geometry.dispose(), [geometry])

  useFrame(({ clock }) => {
    if (reducedMotion) return
    const attr = geometry.getAttribute('position') as BufferAttribute
    const arr = attr.array as Float32Array
    const t = clock.elapsedTime * 0.18
    for (let i = 0; i < count; i++) {
      const ph = seeds[i * 4 + 3]
      arr[i * 3] = seeds[i * 4] + Math.sin(t + ph) * 0.8
      arr[i * 3 + 1] = 0.6 + ((seeds[i * 4 + 1] - 0.6 + t * 0.9 + ph) % 5.2)
      arr[i * 3 + 2] = seeds[i * 4 + 2] + Math.cos(t * 0.8 + ph) * 0.8
    }
    attr.needsUpdate = true
  })

  return (
    <points ref={points} geometry={geometry} frustumCulled={false} raycast={() => null}>
      <pointsMaterial map={glowTexture() as Texture} color={dustColor} size={0.16} sizeAttenuation transparent opacity={dustOpacity} depthWrite={false} blending={AdditiveBlending} fog={false} toneMapped={false} />
    </points>
  )
}

// --- table, frame and podium -----------------------------------------------------------------

const WEDGE_GEO = new CylinderGeometry(0.48, 0.48, 0.1, 6, 1, false, -Math.PI / 4, Math.PI / 2)

interface TableProps {
  /** Colour per seat (0..3) for the centre podium. */
  seatColors: string[]
  viewSeat: number
  theme: SceneTheme
  reducedMotion: boolean
}

/** Open sea around a sand island the board stands on; the water drifts slowly unless motion is reduced. */
function SeaFloor({ reducedMotion }: { reducedMotion: boolean }) {
  const m = sceneryMaterials()
  useFrame((_, dt) => {
    if (reducedMotion) return
    const map = m.water.map
    if (!map) return
    map.offset.x = (map.offset.x + dt * 0.012) % 1
    map.offset.y = (map.offset.y + dt * 0.007) % 1
  })
  return (
    <group>
      <mesh position={[0, -0.16, 0]} rotation={[-Math.PI / 2, 0, 0]} material={m.water} raycast={() => null}>
        <circleGeometry args={[70, 64]} />
      </mesh>
      {/* foam where the waves meet the beach */}
      <mesh position={[0, -0.13, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <ringGeometry args={[12.6, 13.6, 64]} />
        <meshBasicMaterial color="#f2fbff" transparent opacity={0.55} depthWrite={false} />
      </mesh>
      <mesh position={[0, -0.25, 0]} material={m.sand} receiveShadow raycast={() => null}>
        <cylinderGeometry args={[12.8, 13.4, 0.4, 64]} />
      </mesh>
    </group>
  )
}

/** Wooden table top, bevelled board frame with brass inlay, paper playing surface and a goal podium. */
export function Table({ seatColors, viewSeat, theme, reducedMotion }: TableProps) {
  const m = sceneryMaterials()
  const rail = 0.3
  const railC = HALF + 0.15 + rail / 2
  const railTopY = TOP + 0.04
  const brassY = TOP + 0.075
  const brassC = HALF + 0.17
  const angles = useMemo(
    () =>
      [0, 1, 2, 3].map((seat) => {
        const c = homeCell(seat, 5, viewSeat)
        return Math.atan2(c.col + 0.5 - HALF, c.row + 0.5 - HALF)
      }),
    [viewSeat],
  )
  return (
    <group>
      {theme === 'sea' ? (
        <SeaFloor reducedMotion={reducedMotion} />
      ) : (
        // table top
        <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={m.table}>
          <circleGeometry args={[26, 64]} />
        </mesh>
      )}
      {/* plinth and body of the board */}
      <mesh position={[0, 0.02, 0]} material={m.frameH} castShadow receiveShadow>
        <boxGeometry args={[GRID + 1.25, 0.14, GRID + 1.25]} />
      </mesh>
      <mesh position={[0, TOP / 2 - 0.02, 0]} material={m.frameH} castShadow receiveShadow>
        <boxGeometry args={[GRID + 0.9, TOP, GRID + 0.9]} />
      </mesh>
      {/* raised rails around the playing surface */}
      <mesh position={[0, railTopY - 0.06, railC]} material={m.frameH} castShadow receiveShadow>
        <boxGeometry args={[GRID + 0.9, 0.12, rail]} />
      </mesh>
      <mesh position={[0, railTopY - 0.06, -railC]} material={m.frameH} castShadow receiveShadow>
        <boxGeometry args={[GRID + 0.9, 0.12, rail]} />
      </mesh>
      <mesh position={[railC, railTopY - 0.06, 0]} material={m.frameV} castShadow receiveShadow>
        <boxGeometry args={[rail, 0.12, GRID + 0.3]} />
      </mesh>
      <mesh position={[-railC, railTopY - 0.06, 0]} material={m.frameV} castShadow receiveShadow>
        <boxGeometry args={[rail, 0.12, GRID + 0.3]} />
      </mesh>
      {/* brass inlay along the inner edge of the rails */}
      <Bx s={[GRID + 0.34, 0.03, 0.05]} p={[0, brassY, brassC]} c={BRASS} rough={0.3} metal={0.85} shadow={false} />
      <Bx s={[GRID + 0.34, 0.03, 0.05]} p={[0, brassY, -brassC]} c={BRASS} rough={0.3} metal={0.85} shadow={false} />
      <Bx s={[0.05, 0.03, GRID + 0.24]} p={[brassC, brassY, 0]} c={BRASS} rough={0.3} metal={0.85} shadow={false} />
      <Bx s={[0.05, 0.03, GRID + 0.24]} p={[-brassC, brassY, 0]} c={BRASS} rough={0.3} metal={0.85} shadow={false} />
      {/* playing surface */}
      <mesh position={[0, TOP - 0.01, 0]} material={m.paper} receiveShadow>
        <boxGeometry args={[GRID + 0.3, 0.04, GRID + 0.3]} />
      </mesh>
      {/* goal podium: a coloured wedge per seat pointing down its home column */}
      <group position={[0, TOP + 0.04, 0]}>
        <mesh material={glossMat(BRASS, 0.28, 0.85, 0.5)} castShadow receiveShadow>
          <cylinderGeometry args={[0.55, 0.58, 0.08, 32]} />
        </mesh>
        {angles.map((a, seat) => (
          <mesh key={seat} geometry={WEDGE_GEO} material={glossMat(seatColors[seat] ?? '#8a7a66', 0.4, 0, 0.7)} position={[0, 0.07, 0]} rotation={[0, a, 0]} castShadow receiveShadow />
        ))}
        <mesh material={glossMat(BRASS, 0.22, 0.9, 0.5)} position={[0, 0.16, 0]} castShadow>
          <sphereGeometry args={[0.13, 20, 14]} />
        </mesh>
      </group>
    </group>
  )
}
