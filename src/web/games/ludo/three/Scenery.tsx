// Static and ambient scenery of the 3D Ludo table: procedural textures (wood, paper, glow), the
// environment (sky gradient, fog and light rig per the room's `scene` setting), the board frame with
// its centre podium and the floating dust. The theme-specific surroundings live in ./Backdrops. Everything is generated at runtime from canvases, nothing is downloaded, and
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
import type { SceneTheme } from '../scenes'
import { Bx, glossMat } from './parts'

const HALF = GRID / 2
export const TOP = 0.3 // height of the board surface (shared with Board3D)
export const BRASS = '#d9a93a'
export const PARCHMENT = '#f3ead6'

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
  cosmos: {
    bg: ['#03061a', '#0f1a4a', '#010208'],
    fog: ['#050a22', 55, 140],
    hemi: ['#c8d8ff', '#070a20', 0.34],
    key: ['#ffffff', 2.3],
    fill: '#6f9bff',
    rim: '#9b6bff',
    dust: ['#cfe0ff', 0.7],
  },
  ubermensch: {
    bg: ['#080102', '#3a0509', '#030001'],
    fog: ['#120204', 45, 120],
    hemi: ['#ffd6d6', '#1a0204', 0.3],
    key: ['#ffffff', 2.3],
    fill: '#ff3b3b',
    rim: '#ffd23a',
    dust: ['#ffd84a', 0.7],
  },
  space: {
    bg: ['#010208', '#0b1030', '#010104'],
    fog: ['#05071a', 70, 180],
    hemi: ['#c8d4ff', '#0a0a1e', 0.4],
    key: ['#fff6e6', 2.4],
    fill: '#7f9bff',
    rim: '#c58bff',
    dust: ['#cfe0ff', 0.45],
  },
  snow: {
    bg: ['#8fa9c2', '#dfe8f0', '#9db2c6'],
    fog: ['#d6e2ec', 32, 90],
    hemi: ['#eef6ff', '#8fa3b5', 0.7],
    key: ['#fffaf0', 2.1],
    fill: '#a9c8ff',
    rim: '#ffd9b0',
    dust: ['#ffffff', 0.6],
  },
  blackpink: {
    bg: ['#080104', '#3a0620', '#030001'],
    fog: ['#14030b', 45, 120],
    hemi: ['#ffd6ea', '#1a0410', 0.32],
    key: ['#ffffff', 2.3],
    fill: '#ff4fa3',
    rim: '#ff9ccf',
    dust: ['#ff9ccf', 0.7],
  },
  sakura: {
    bg: ['#9fc3e6', '#fde3ec', '#c9a3b6'],
    fog: ['#f6dde7', 36, 95],
    hemi: ['#fff4f8', '#6f8f4f', 0.65],
    key: ['#fff6ec', 2.3],
    fill: '#ffc6dc',
    rim: '#ffd9b0',
    dust: ['#ffc6dc', 0.55],
  },
  desert: {
    bg: ['#3b3a78', '#f29a52', '#ffd08a'],
    fog: ['#f2b277', 40, 110],
    hemi: ['#ffe2bf', '#8a4f2a', 0.55],
    key: ['#ffc58a', 2.4],
    fill: '#8f8fd8',
    rim: '#ff9a4a',
    dust: ['#ffd9a0', 0.45],
  },
  prison: {
    bg: ['#101311', '#1e2420', '#070908'],
    fog: ['#1a1f1c', 34, 95],
    hemi: ['#e8f0e0', '#2a2a24', 0.5],
    key: ['#fff1d0', 2.2],
    fill: '#9fb8d8',
    rim: '#ffcf8a',
    dust: ['#e8e0c8', 0.45],
  },
  hospital: {
    bg: ['#4a625c', '#a9c4bc', '#3e524d'],
    fog: ['#dbe8e3', 40, 110],
    hemi: ['#ffffff', '#9fb8b0', 0.75],
    key: ['#ffffff', 2.0],
    fill: '#bfe8ff',
    rim: '#e8fff6',
    dust: ['#ffffff', 0.3],
  },
  haunted: {
    bg: ['#05040a', '#1a1430', '#020104'],
    fog: ['#120e1c', 30, 85],
    hemi: ['#9fb0d8', '#1a1410', 0.32],
    key: ['#bcd0ff', 1.6],
    fill: '#6f7fb8',
    rim: '#ff9a4a',
    dust: ['#d8d0c0', 0.6],
  },
  tet: {
    bg: ['#05030c', '#2a0a16', '#4a0c0c'],
    fog: ['#2a0a10', 40, 110],
    hemi: ['#ffe0c0', '#3a0a0a', 0.5],
    key: ['#fff0d8', 2.3],
    fill: '#ff6a4a',
    rim: '#ffd23a',
    dust: ['#ffd84a', 0.55],
  },
  noel: {
    bg: ['#0a1428', '#2a4a70', '#cfdceb'],
    fog: ['#2a4060', 36, 100],
    hemi: ['#dfe8ff', '#6f8aa8', 0.6],
    key: ['#fff4e0', 2.2],
    fill: '#8fb0ff',
    rim: '#ffcf8a',
    dust: ['#ffffff', 0.6],
  },
  trungthu: {
    bg: ['#03051a', '#14204e', '#0a0f2a'],
    fog: ['#0c1232', 45, 120],
    hemi: ['#d8e0ff', '#1a1430', 0.45],
    key: ['#fff4d0', 2.2],
    fill: '#7f9bff',
    rim: '#ffb84a',
    dust: ['#ffd88a', 0.55],
  },
  quockhanh: {
    bg: ['#04030a', '#1a0a20', '#3a0608'],
    fog: ['#1e0608', 45, 120],
    hemi: ['#ffe6d0', '#3a0606', 0.5],
    key: ['#fff4e0', 2.3],
    fill: '#ff4a3a',
    rim: '#ffdf3a',
    dust: ['#ffdf3a', 0.55],
  },
  hungvuong: {
    bg: ['#7fb2d8', '#f2e2b8', '#8a6a3a'],
    fog: ['#e8d8b0', 40, 110],
    hemi: ['#fff4dc', '#6b5a2a', 0.6],
    key: ['#fff0d0', 2.4],
    fill: '#b0d0ff',
    rim: '#ffcf7a',
    dust: ['#ffe8b0', 0.4],
  },
  phunu: {
    bg: ['#f7b8cf', '#ffe4ee', '#d68aa8'],
    fog: ['#fbd6e4', 36, 95],
    hemi: ['#fff2f7', '#a85a7a', 0.65],
    key: ['#fff4f0', 2.2],
    fill: '#ffb0d0',
    rim: '#ffd9b0',
    dust: ['#ff9cc4', 0.55],
  },
  nhagiao: {
    bg: ['#9fc8e8', '#f7ecd0', '#b8a070'],
    fog: ['#efe4c8', 38, 100],
    hemi: ['#fffaf0', '#7a6a3f', 0.65],
    key: ['#fff6e4', 2.3],
    fill: '#bfd8ff',
    rim: '#ffd9a0',
    dust: ['#fff2c8', 0.4],
  },
}

// --- procedural textures ---------------------------------------------------------------------

/** Small deterministic PRNG so textures look identical on every device and reload. */
export function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void, repeat = false): CanvasTexture {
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

/** Flat colour sprinkled with fine light and dark grains; tiles seamlessly. */
export function grainTexture(seed: number, base: string, dark: string, light: string): CanvasTexture {
  return canvasTexture(
    256,
    (ctx, s) => {
      const rand = rng(seed)
      ctx.fillStyle = base
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 4000; i++) {
        ctx.globalAlpha = 0.05 + rand() * 0.12
        ctx.fillStyle = rand() > 0.5 ? dark : light
        ctx.fillRect(rand() * s, rand() * s, 1 + rand() * 1.5, 1 + rand() * 1.5)
      }
      ctx.globalAlpha = 1
    },
    true,
  )
}

// --- shared materials ------------------------------------------------------------------------

let materialCache: {
  frameH: MeshStandardMaterial
  frameV: MeshStandardMaterial
  table: MeshStandardMaterial
  paper: MeshStandardMaterial
} | null = null
export function sceneryMaterials() {
  if (!materialCache) {
    materialCache = {
      frameH: new MeshStandardMaterial({ map: frameWood(false), roughness: 0.42, metalness: 0.05 }),
      frameV: new MeshStandardMaterial({ map: frameWood(true), roughness: 0.42, metalness: 0.05 }),
      table: new MeshStandardMaterial({ map: tableTexture(), roughness: 0.62, metalness: 0 }),
      paper: new MeshStandardMaterial({ map: paperTexture(), roughness: 0.88 }),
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
}

/** Wooden table top, bevelled board frame with brass inlay, paper playing surface and a goal podium. */
export function Table({ seatColors, viewSeat, theme }: TableProps) {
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
      {/* table top (the other themes draw their own ground in ./Backdrops) */}
      {theme === 'room' && (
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
