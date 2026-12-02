// Theme-specific surroundings of the 3D Ludo board (the room's cosmetic `scene` setting): the
// ground the board stands on and the set dressing around it. The sky gradient, fog and lights come
// from ./Scenery (Atmosphere, Lights). The wooden room needs nothing here: its table top is part of
// Scenery's Table.
//
// Everything is procedural (canvas textures, primitive geometry), created once per module and
// shared, so switching themes or remounting the board never rebuilds textures. Nothing here takes
// pointer events. Animations stop when the user prefers reduced motion; `lowPower` thins out the
// particle counts on phones.
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  type Group,
  IcosahedronGeometry,
  type InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  type Sprite,
  type Texture,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SceneTheme } from '../scenes'
import { HauntedHouse, Hospital, Prison } from './Interiors'
import { canvasTexture, glowTexture, grainTexture, rng } from './Scenery'

export interface BackdropProps {
  theme: SceneTheme
  reducedMotion: boolean
  /** Fewer particles (phones, coarse pointers). */
  lowPower: boolean
}

const noRaycast = () => null

/** Ground and set dressing for the chosen theme (nothing for the wooden room). */
export function Backdrop({ theme, reducedMotion, lowPower }: BackdropProps) {
  switch (theme) {
    case 'sea':
      return <SeaFloor reducedMotion={reducedMotion} />
    case 'cosmos':
    case 'ubermensch':
    case 'blackpink':
      return <ConcertStage key={theme} show={theme} reducedMotion={reducedMotion} lowPower={lowPower} />
    case 'space':
      return <SpaceVoid reducedMotion={reducedMotion} lowPower={lowPower} />
    case 'snow':
      return <SnowField reducedMotion={reducedMotion} lowPower={lowPower} />
    case 'sakura':
      return <SakuraGarden reducedMotion={reducedMotion} lowPower={lowPower} />
    case 'desert':
      return <Desert reducedMotion={reducedMotion} />
    case 'prison':
      return <Prison reducedMotion={reducedMotion} />
    case 'hospital':
      return <Hospital reducedMotion={reducedMotion} />
    case 'haunted':
      return <HauntedHouse reducedMotion={reducedMotion} />
    default:
      return null
  }
}

/** Points cloud sharing the soft glow sprite, additive and unaffected by fog. */
function GlowPoints({ geometry, size, opacity = 1, sizeAttenuation = true, color = '#ffffff' }: { geometry: BufferGeometry; size: number; opacity?: number; sizeAttenuation?: boolean; color?: string }) {
  return (
    <points geometry={geometry} frustumCulled={false} raycast={noRaycast}>
      <pointsMaterial
        map={glowTexture() as Texture}
        color={color}
        size={size}
        sizeAttenuation={sizeAttenuation}
        transparent
        opacity={opacity}
        depthWrite={false}
        blending={AdditiveBlending}
        fog={false}
        toneMapped={false}
        vertexColors={geometry.hasAttribute('color')}
      />
    </points>
  )
}

function pointsGeometry(positions: Float32Array, colors?: Float32Array): BufferGeometry {
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  if (colors) geo.setAttribute('color', new BufferAttribute(colors, 3))
  return geo
}

// --- sea -------------------------------------------------------------------------------------

let seaMats: { water: MeshStandardMaterial; sand: MeshStandardMaterial } | null = null
function seaMaterials() {
  if (!seaMats) {
    const water = canvasTexture(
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
    const sand = grainTexture(53, '#e8cf9a', '#b8935a', '#fff4d8')
    sand.repeat.set(4, 4)
    seaMats = {
      water: new MeshStandardMaterial({ map: water, roughness: 0.18, metalness: 0.15 }),
      sand: new MeshStandardMaterial({ map: sand, roughness: 0.95 }),
    }
  }
  return seaMats
}

/** Open sea around a sand island the board stands on; the water drifts slowly unless motion is reduced. */
function SeaFloor({ reducedMotion }: { reducedMotion: boolean }) {
  const m = seaMaterials()
  useFrame((_, dt) => {
    if (reducedMotion) return
    const map = m.water.map
    if (!map) return
    map.offset.x = (map.offset.x + dt * 0.012) % 1
    map.offset.y = (map.offset.y + dt * 0.007) % 1
  })
  return (
    <group>
      <mesh position={[0, -0.16, 0]} rotation={[-Math.PI / 2, 0, 0]} material={m.water} raycast={noRaycast}>
        <circleGeometry args={[70, 64]} />
      </mesh>
      {/* foam where the waves meet the beach */}
      <mesh position={[0, -0.13, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <ringGeometry args={[12.6, 13.6, 64]} />
        <meshBasicMaterial color="#f2fbff" transparent opacity={0.55} depthWrite={false} />
      </mesh>
      <mesh position={[0, -0.25, 0]} material={m.sand} receiveShadow raycast={noRaycast}>
        <cylinderGeometry args={[12.8, 13.4, 0.4, 64]} />
      </mesh>
    </group>
  )
}

// --- concert ---------------------------------------------------------------------------------
// Three shows share one stage (riser, truss, LED walls, moving heads, crowd); each has its own LED
// wall art, beam colours, rim pulse and set piece: COSMOS (BIGBANG, deep-space blues and a ringed
// planet), ÜBERMENSCH (G-Dragon, black and blood red with a halo ring above the stage) and BORN
// PINK (BLACKPINK, black and pink with a neon heart and a sea of pink light sticks).

type ConcertShow = 'cosmos' | 'ubermensch' | 'blackpink'

const LIGHTSTICK = '#ffd21f' // the yellow crown light sticks of the BIGBANG / G-Dragon fandom
const PINK = '#ff4fa3' // the pink hammer light sticks of the BLACKPINK fandom

interface ShowStyle {
  /** LED wall gradient: edges, centre. */
  wall: [string, string]
  /** Centre glow behind the title. */
  glow: string
  title: string
  subtitle: string
  titleColor: string
  subtitleColor: string
  beams: string[]
  /** LED rim of the riser pulses between these two. */
  rim: [string, string]
  /** Light stick colours of the crowd: main colour, then the occasional others. */
  crowd: [string, string, string]
  floor: string
}

const SHOWS: Record<ConcertShow, ShowStyle> = {
  cosmos: {
    wall: ['#0b1a4a', '#03061a'],
    glow: 'rgba(120,170,255,0.35)',
    title: 'COSMOS',
    subtitle: 'BIGBANG · LIVE IN CONCERT',
    titleColor: '#e8f0ff',
    subtitleColor: '#9fc3ff',
    beams: ['#6fd3ff', '#8a6bff', '#ffffff', LIGHTSTICK],
    rim: ['#5ab8ff', '#9b6bff'],
    crowd: [LIGHTSTICK, '#cfe4ff', '#8a6bff'],
    floor: '#070b1a',
  },
  ubermensch: {
    wall: ['#3a0006', '#070000'],
    glow: 'rgba(255,40,40,0.35)',
    title: 'ÜBERMENSCH',
    subtitle: 'G-DRAGON · LIVE IN CONCERT',
    titleColor: '#ffffff',
    subtitleColor: '#ff6b6b',
    beams: ['#ff2a2a', '#ffffff', LIGHTSTICK, '#ff2a2a'],
    rim: ['#ff2a2a', '#ffffff'],
    crowd: [LIGHTSTICK, '#ffffff', '#ff3b3b'],
    floor: '#0e0607',
  },
  blackpink: {
    wall: ['#2a0718', '#050003'],
    glow: 'rgba(255,79,163,0.4)',
    title: 'BLACKPINK',
    subtitle: 'BORN PINK · WORLD TOUR',
    titleColor: '#ff8cc6',
    subtitleColor: '#ffd1e6',
    beams: ['#ff4fa3', '#ffffff', '#ff9ccf', '#ff4fa3'],
    rim: ['#ff4fa3', '#ffffff'],
    crowd: [PINK, '#ffffff', '#ff9ccf'],
    floor: '#0d0609',
  },
}

/** Filled crown centred at (cx, cy), `w` wide. */
function drawCrown(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number): void {
  const h = w * 0.62
  const l = cx - w / 2
  const b = cy + h / 2
  ctx.beginPath()
  ctx.moveTo(l, b)
  ctx.lineTo(l, cy - h * 0.15)
  ctx.lineTo(l + w * 0.25, cy + h * 0.12)
  ctx.lineTo(cx, cy - h / 2)
  ctx.lineTo(l + w * 0.75, cy + h * 0.12)
  ctx.lineTo(l + w, cy - h * 0.15)
  ctx.lineTo(l + w, b)
  ctx.closePath()
  ctx.fill()
  for (const [x, y] of [
    [l, cy - h * 0.15],
    [cx, cy - h / 2],
    [l + w, cy - h * 0.15],
  ] as const) {
    ctx.beginPath()
    ctx.arc(x, y, w * 0.07, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** COSMOS wall art: a starfield with a ringed planet and a crown over the title. */
function drawCosmosArt(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const rand = rng(91)
  for (let i = 0; i < 260; i++) {
    ctx.globalAlpha = 0.3 + rand() * 0.7
    ctx.fillStyle = rand() > 0.8 ? '#bcd4ff' : '#ffffff'
    const r = rand() * 1.8 + 0.4
    ctx.beginPath()
    ctx.arc(rand() * W, rand() * H, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // ringed planet on the right
  const px = W * 0.83
  const py = H * 0.34
  const planet = ctx.createRadialGradient(px - 25, py - 25, 6, px, py, 70)
  planet.addColorStop(0, '#d9c2ff')
  planet.addColorStop(0.6, '#6a4bd8')
  planet.addColorStop(1, '#1b1050')
  ctx.fillStyle = planet
  ctx.beginPath()
  ctx.arc(px, py, 70, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(190,220,255,0.8)'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.ellipse(px, py, 125, 26, -0.25, 0, Math.PI * 2)
  ctx.stroke()
  // small moon on the left
  ctx.fillStyle = '#9fb6d8'
  ctx.beginPath()
  ctx.arc(W * 0.15, H * 0.7, 26, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = LIGHTSTICK
  ctx.shadowColor = LIGHTSTICK
  ctx.shadowBlur = 24
  drawCrown(ctx, W / 2, 92, 100)
}

/** ÜBERMENSCH wall art: a red sun disc with radiating rays behind the title. */
function drawUbermenschArt(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.fillStyle = 'rgba(255,40,40,0.16)'
  for (let i = 0; i < 24; i++) {
    ctx.rotate((Math.PI * 2) / 24)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(W, -22)
    ctx.lineTo(W, 22)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  ctx.fillStyle = '#c4000f'
  ctx.shadowColor = '#ff2a2a'
  ctx.shadowBlur = 40
  ctx.beginPath()
  ctx.arc(W / 2, H / 2 - 10, 120, 0, Math.PI * 2)
  ctx.fill()
  ctx.shadowBlur = 0
  // thin white frame lines, stark and graphic
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'
  ctx.lineWidth = 3
  ctx.strokeRect(24, 24, W - 48, H - 48)
}

/** Heart path centred at (cx, cy), `w` wide. */
function heartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number): void {
  const h = w * 0.9
  ctx.beginPath()
  ctx.moveTo(cx, cy + h * 0.45)
  ctx.bezierCurveTo(cx - w * 0.6, cy + h * 0.05, cx - w * 0.5, cy - h * 0.5, cx, cy - h * 0.2)
  ctx.bezierCurveTo(cx + w * 0.5, cy - h * 0.5, cx + w * 0.6, cy + h * 0.05, cx, cy + h * 0.45)
  ctx.closePath()
}

/** BORN PINK wall art: a big neon heart outline behind the title, small hearts scattered around. */
function drawBlackpinkArt(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const rand = rng(57)
  for (let i = 0; i < 40; i++) {
    ctx.globalAlpha = 0.25 + rand() * 0.5
    ctx.fillStyle = rand() > 0.3 ? PINK : '#ffffff'
    heartPath(ctx, rand() * W, rand() * H, 14 + rand() * 26)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  ctx.strokeStyle = PINK
  ctx.shadowColor = PINK
  ctx.shadowBlur = 30
  ctx.lineWidth = 10
  heartPath(ctx, W / 2, H / 2 + 10, 420)
  ctx.stroke()
  ctx.shadowBlur = 0
}

interface ConcertMats {
  floor: MeshStandardMaterial
  stage: MeshStandardMaterial
  truss: MeshStandardMaterial
  screen: MeshBasicMaterial
  beams: MeshBasicMaterial[]
}

const concertMats: Partial<Record<ConcertShow, ConcertMats>> = {}
let beamFade: CanvasTexture | null = null

function concertMaterials(show: ConcertShow): ConcertMats {
  const cached = concertMats[show]
  if (cached) return cached
  const style = SHOWS[show]
  // LED wall content, 3:1 like the wall itself
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 400
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const W = canvas.width
    const H = canvas.height
    const g = ctx.createLinearGradient(0, 0, W, 0)
    g.addColorStop(0, style.wall[0])
    g.addColorStop(0.5, style.wall[1])
    g.addColorStop(1, style.wall[0])
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    const glow = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.45)
    glow.addColorStop(0, style.glow)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, W, H)
    if (show === 'cosmos') drawCosmosArt(ctx, W, H)
    else if (show === 'blackpink') drawBlackpinkArt(ctx, W, H)
    else drawUbermenschArt(ctx, W, H)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = style.titleColor
    ctx.shadowColor = style.subtitleColor
    ctx.shadowBlur = 22
    ctx.font = '900 130px "Arial Black", Impact, sans-serif'
    ctx.fillText(style.title, W / 2, 222, W - 120)
    ctx.shadowBlur = 0
    ctx.font = '700 38px Arial, sans-serif'
    ctx.fillStyle = style.subtitleColor
    ctx.fillText(style.subtitle, W / 2, 330)
    // LED pixel grid
    ctx.fillStyle = 'rgba(0,0,0,0.3)'
    for (let i = 0; i < W; i += 6) ctx.fillRect(i, 0, 1.5, H)
    for (let i = 0; i < H; i += 6) ctx.fillRect(0, i, W, 1.5)
  }
  const screen = new CanvasTexture(canvas)
  screen.colorSpace = 'srgb'
  screen.anisotropy = 4
  beamFade ??= canvasTexture(64, (c, s) => {
    const fade = c.createLinearGradient(0, 0, 0, s)
    fade.addColorStop(0, '#ffffff')
    fade.addColorStop(0.55, '#5a5a5a')
    fade.addColorStop(1, '#000000')
    c.fillStyle = fade
    c.fillRect(0, 0, s, s)
  })
  const fade = beamFade
  const beam = (color: string) =>
    new MeshBasicMaterial({ color, alphaMap: fade, transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false, toneMapped: false })
  const mats: ConcertMats = {
    floor: new MeshStandardMaterial({ color: style.floor, roughness: 0.35, metalness: 0.4 }),
    stage: new MeshStandardMaterial({ color: '#141018', roughness: 0.25, metalness: 0.55 }),
    truss: new MeshStandardMaterial({ color: '#3a3842', roughness: 0.4, metalness: 0.8 }),
    screen: new MeshBasicMaterial({ map: screen, toneMapped: false, fog: false }),
    beams: style.beams.map(beam),
  }
  concertMats[show] = mats
  return mats
}

const BEAM_LEN = 17
const BEAM_GEO = (() => {
  const g = new ConeGeometry(2.4, BEAM_LEN, 24, 1, true)
  g.translate(0, -BEAM_LEN / 2, 0) // apex at the origin, opening downwards
  return g
})()

const SCREEN_Z = -24
const SCREEN_W = 30
const SCREEN_H = 10

/** Light sticks waved by the crowd around the stage, rippling in a slow wave. */
function Crowd({ show, reducedMotion, lowPower }: { show: ConcertShow; reducedMotion: boolean; lowPower: boolean }) {
  const count = lowPower ? 700 : 1600
  const { geometry, base } = useMemo(() => {
    const rand = rng(77)
    const pos = new Float32Array(count * 3)
    const col = new Float32Array(count * 3)
    const [main, second, third] = SHOWS[show].crowd.map((c) => new Color(c)) as [Color, Color, Color]
    let i = 0
    while (i < count) {
      const a = rand() * Math.PI * 2
      const r = 15.5 + Math.sqrt(rand()) * 34
      const x = Math.sin(a) * r
      const z = Math.cos(a) * r
      if (z < SCREEN_Z + 6 && Math.abs(x) < SCREEN_W / 2 + 4) continue // keep the back of the stage clear
      pos[i * 3] = x
      pos[i * 3 + 1] = 1.3 + rand() * 0.5
      pos[i * 3 + 2] = z
      const c = rand() < 0.86 ? main : rand() < 0.6 ? second : third
      col[i * 3] = c.r
      col[i * 3 + 1] = c.g
      col[i * 3 + 2] = c.b
      i++
    }
    return { geometry: pointsGeometry(pos, col), base: pos.slice() }
  }, [count, show])
  useEffect(() => () => geometry.dispose(), [geometry])
  useFrame(({ clock }) => {
    if (reducedMotion) return
    const attr = geometry.getAttribute('position') as BufferAttribute
    const arr = attr.array as Float32Array
    const t = clock.elapsedTime * 3.2
    for (let i = 0; i < count; i++) {
      const x = base[i * 3]!
      const z = base[i * 3 + 2]!
      const ph = Math.atan2(x, z) * 3 + Math.hypot(x, z) * 0.15
      arr[i * 3] = x + Math.sin(t + ph) * 0.18
      arr[i * 3 + 1] = base[i * 3 + 1]! + Math.max(0, Math.sin(t * 0.5 + ph)) * 0.45
    }
    attr.needsUpdate = true
  })
  return <GlowPoints geometry={geometry} size={0.55} />
}

/** Moving heads on the truss sweeping coloured beams over the stage. */
function Beams({ show, reducedMotion }: { show: ConcertShow; reducedMotion: boolean }) {
  const m = concertMaterials(show)
  const heads = useRef<(Group | null)[]>([])
  const rig = useMemo(() => [-15, -9, -3, 3, 9, 15].map((x, i) => ({ x, mat: m.beams[i % m.beams.length]!, ph: i * 1.1, dir: i % 2 ? 1 : -1 })), [m])
  useFrame(({ clock }) => {
    const t = reducedMotion ? 0 : clock.elapsedTime
    rig.forEach((b, i) => {
      const g = heads.current[i]
      if (!g) return
      g.rotation.z = Math.sin(t * 0.7 * b.dir + b.ph) * 0.55 - b.x * 0.025
      g.rotation.x = 0.35 + Math.sin(t * 0.5 + b.ph) * 0.25
    })
  })
  return (
    <group position={[0, 13, -12]}>
      {rig.map((b, i) => (
        <group key={b.x} position={[b.x, 0, 0]} ref={(g) => void (heads.current[i] = g)}>
          <mesh geometry={BEAM_GEO} material={b.mat} raycast={noRaycast} renderOrder={3} />
        </group>
      ))}
    </group>
  )
}

/** COSMOS set piece: stars over the arena and a slowly turning ringed planet above the LED wall. */
function CosmosSky({ reducedMotion, lowPower }: { reducedMotion: boolean; lowPower: boolean }) {
  const count = lowPower ? 300 : 700
  const geometry = useMemo(() => {
    const rand = rng(131)
    const pos = new Float32Array(count * 3)
    const col = new Float32Array(count * 3)
    const tints = [new Color('#ffffff'), new Color('#bcd4ff'), new Color('#d9c2ff')]
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2
      const elev = 0.15 + rand() * 1.2
      const r = 60 + rand() * 20
      pos[i * 3] = Math.sin(a) * Math.cos(elev) * r
      pos[i * 3 + 1] = Math.sin(elev) * r * 0.7 + 6
      pos[i * 3 + 2] = Math.cos(a) * Math.cos(elev) * r
      const c = tints[i % tints.length]!
      col[i * 3] = c.r
      col[i * 3 + 1] = c.g
      col[i * 3 + 2] = c.b
    }
    return pointsGeometry(pos, col)
  }, [count])
  useEffect(() => () => geometry.dispose(), [geometry])
  const planet = useRef<Group>(null)
  useFrame((_, dt) => {
    if (reducedMotion || !planet.current) return
    planet.current.rotation.y += dt * 0.15
  })
  return (
    <group>
      <GlowPoints geometry={geometry} size={0.9} />
      <group ref={planet} position={[0, 22, SCREEN_Z - 6]} rotation={[0.35, 0, 0.2]}>
        <mesh raycast={noRaycast}>
          <sphereGeometry args={[3.2, 32, 24]} />
          <meshStandardMaterial color="#6a4bd8" emissive="#2a1a80" emissiveIntensity={0.8} roughness={0.6} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
          <ringGeometry args={[4.3, 6.4, 64]} />
          <meshBasicMaterial color="#9fc3ff" transparent opacity={0.55} side={DoubleSide} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}

/** ÜBERMENSCH set piece: a glowing red halo ring hanging over the stage, slowly turning. */
function UbermenschHalo({ reducedMotion }: { reducedMotion: boolean }) {
  const halo = useRef<Group>(null)
  const mat = useRef<MeshBasicMaterial>(null)
  useFrame(({ clock }, dt) => {
    if (reducedMotion) return
    if (halo.current) halo.current.rotation.z += dt * 0.25
    mat.current?.color.setRGB(1, 0.1 + 0.08 * Math.sin(clock.elapsedTime * 2), 0.1)
  })
  return (
    <group ref={halo} position={[0, 18, SCREEN_Z + 2]}>
      <mesh raycast={noRaycast}>
        <torusGeometry args={[6.5, 0.28, 12, 96]} />
        <meshBasicMaterial ref={mat} color="#ff1a1a" toneMapped={false} fog={false} />
      </mesh>
      <mesh raycast={noRaycast}>
        <torusGeometry args={[5.6, 0.08, 8, 96]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} fog={false} />
      </mesh>
    </group>
  )
}

/** BORN PINK set piece: a neon heart of pink lights hanging over the stage, beating slowly. */
function NeonHeart({ reducedMotion }: { reducedMotion: boolean }) {
  const geometry = useMemo(() => {
    const count = 160
    const pos = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const t = (i / count) * Math.PI * 2
      // classic heart curve, scaled to about 7 units wide
      pos[i * 3] = Math.sin(t) ** 3 * 4.2
      pos[i * 3 + 1] = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 0.24
      pos[i * 3 + 2] = 0
    }
    return pointsGeometry(pos)
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const heart = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (reducedMotion || !heart.current) return
    // a double beat every ~1.2 s
    const t = (clock.elapsedTime % 1.2) / 1.2
    const beat = Math.exp(-((t - 0.1) ** 2) / 0.002) * 0.12 + Math.exp(-((t - 0.3) ** 2) / 0.002) * 0.08
    heart.current.scale.setScalar(1 + beat)
  })
  return (
    <group ref={heart} position={[0, 19, SCREEN_Z + 2]}>
      <points geometry={geometry} frustumCulled={false} raycast={noRaycast}>
        <pointsMaterial map={glowTexture() as Texture} color={PINK} size={1.1} transparent depthWrite={false} blending={AdditiveBlending} fog={false} toneMapped={false} />
      </points>
    </group>
  )
}

/** Concert stage: the board on a riser lit by moving beams, an LED wall and a sea of light sticks. */
function ConcertStage({ show, reducedMotion, lowPower }: { show: ConcertShow; reducedMotion: boolean; lowPower: boolean }) {
  const m = concertMaterials(show)
  const rimA = useMemo(() => new Color(SHOWS[show].rim[0]), [show])
  const rimB = useMemo(() => new Color(SHOWS[show].rim[1]), [show])
  const ring = useRef<MeshBasicMaterial>(null)
  useFrame(({ clock }) => {
    const t = reducedMotion ? 0 : clock.elapsedTime
    // the LED rim pulses between the show's two colours; the walls breathe with it
    const k = (Math.sin(t * 1.6) + 1) / 2
    ring.current?.color.lerpColors(rimA, rimB, k)
    m.screen.color.setScalar(0.82 + 0.18 * Math.sin(t * 2.4))
  })
  return (
    <group>
      <mesh position={[0, -0.6, 0]} rotation={[-Math.PI / 2, 0, 0]} material={m.floor} receiveShadow raycast={noRaycast}>
        <circleGeometry args={[70, 64]} />
      </mesh>
      {/* stage riser with a glowing LED rim */}
      <mesh position={[0, -0.32, 0]} material={m.stage} receiveShadow raycast={noRaycast}>
        <cylinderGeometry args={[12.6, 13, 0.56, 64]} />
      </mesh>
      <mesh position={[0, -0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <ringGeometry args={[12.2, 12.6, 64]} />
        <meshBasicMaterial ref={ring} color={SHOWS[show].rim[0]} toneMapped={false} />
      </mesh>
      {/* LED wall with its frame, and two side screens angled toward the crowd */}
      <group position={[0, SCREEN_H / 2 + 1.5, SCREEN_Z]}>
        <mesh position={[0, 0, -0.3]} material={m.truss} raycast={noRaycast}>
          <boxGeometry args={[SCREEN_W + 1, SCREEN_H + 1, 0.5]} />
        </mesh>
        <mesh material={m.screen} raycast={noRaycast}>
          <planeGeometry args={[SCREEN_W, SCREEN_H]} />
        </mesh>
      </group>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 24, 7, -15]} rotation={[0, -side * 0.75, 0]}>
          <mesh position={[0, 0, -0.25]} material={m.truss} raycast={noRaycast}>
            <boxGeometry args={[12.6, 4.6, 0.4]} />
          </mesh>
          <mesh material={m.screen} raycast={noRaycast}>
            <planeGeometry args={[12, 4]} />
          </mesh>
          <mesh position={[0, -4.5, -0.3]} material={m.truss} raycast={noRaycast}>
            <boxGeometry args={[0.5, 5, 0.5]} />
          </mesh>
        </group>
      ))}
      {/* lighting truss */}
      <mesh position={[0, 13.3, -12]} material={m.truss} raycast={noRaycast}>
        <boxGeometry args={[36, 0.6, 0.6]} />
      </mesh>
      {[-18, 18].map((x) => (
        <mesh key={x} position={[x, 6.4, -12]} material={m.truss} raycast={noRaycast}>
          <boxGeometry args={[0.6, 14, 0.6]} />
        </mesh>
      ))}
      <Beams show={show} reducedMotion={reducedMotion} />
      <Crowd show={show} reducedMotion={reducedMotion} lowPower={lowPower} />
      {show === 'cosmos' && <CosmosSky reducedMotion={reducedMotion} lowPower={lowPower} />}
      {show === 'ubermensch' && <UbermenschHalo reducedMotion={reducedMotion} />}
      {show === 'blackpink' && <NeonHeart reducedMotion={reducedMotion} />}
    </group>
  )
}

// --- space -----------------------------------------------------------------------------------

function craterTexture(seed: number, base: string, dark: string, light: string): CanvasTexture {
  return canvasTexture(
    256,
    (ctx, s) => {
      const rand = rng(seed)
      ctx.fillStyle = base
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 70; i++) {
        const x = rand() * s
        const y = rand() * s
        const r = 2 + rand() * 12
        ctx.globalAlpha = 0.25 + rand() * 0.3
        ctx.fillStyle = dark
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 0.2
        ctx.strokeStyle = light
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(x - r * 0.15, y - r * 0.15, r, Math.PI, Math.PI * 1.6)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    },
    true,
  )
}

let spaceMats: { rock: MeshStandardMaterial; planet: MeshStandardMaterial; moon: MeshStandardMaterial } | null = null
function spaceMaterials() {
  if (!spaceMats) {
    const bands = canvasTexture(256, (ctx, s) => {
      const rand = rng(17)
      const colors = ['#e0a96d', '#c97b4a', '#f3d3a1', '#a85d3a', '#e8c08a']
      let y = 0
      while (y < s) {
        const h = 6 + rand() * 26
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)]!
        ctx.fillRect(0, y, s, h)
        y += h
      }
      ctx.globalAlpha = 0.15
      ctx.fillStyle = '#ffffff'
      for (let i = 0; i < 40; i++) ctx.fillRect(0, rand() * s, s, 1 + rand() * 2)
      ctx.globalAlpha = 1
    })
    spaceMats = {
      rock: new MeshStandardMaterial({ map: craterTexture(23, '#5b5866', '#2c2a33', '#a8a4b8'), roughness: 0.95, flatShading: true }),
      planet: new MeshStandardMaterial({ map: bands, roughness: 0.8, emissive: new Color('#3a1a08'), emissiveIntensity: 0.35, fog: false }),
      moon: new MeshStandardMaterial({ map: craterTexture(31, '#b9bcc8', '#6e7080', '#ffffff'), roughness: 0.9, fog: false }),
    }
  }
  return spaceMats
}

const ROCKS: ReadonlyArray<[number, number, number, number]> = [
  [-17, -2, -6, 1.3],
  [15, 1.5, -10, 0.9],
  [19, -3, 4, 1.6],
  [-13, 3, -16, 0.7],
]

/** The board on a floating asteroid among stars, with a ringed planet and a moon. */
function SpaceVoid({ reducedMotion, lowPower }: { reducedMotion: boolean; lowPower: boolean }) {
  const m = spaceMaterials()
  const planet = useRef<Group>(null)
  const stars = useMemo(() => {
    const count = lowPower ? 900 : 2000
    const rand = rng(5)
    const pos = new Float32Array(count * 3)
    const col = new Float32Array(count * 3)
    const tints = ['#ffffff', '#cfe0ff', '#ffe9c4', '#d9c8ff'].map((c) => new Color(c))
    for (let i = 0; i < count; i++) {
      // spread over the upper half of a shell inside the camera's far plane
      const u = rand() * 2 - 1
      const a = rand() * Math.PI * 2
      const r = 70 + rand() * 20
      const q = Math.sqrt(1 - u * u)
      pos[i * 3] = Math.cos(a) * q * r
      pos[i * 3 + 1] = Math.abs(u) * r * 0.8 - 6
      pos[i * 3 + 2] = Math.sin(a) * q * r
      const c = tints[Math.floor(rand() * tints.length)]!
      const b = 0.4 + rand() * 0.6
      col[i * 3] = c.r * b
      col[i * 3 + 1] = c.g * b
      col[i * 3 + 2] = c.b * b
    }
    return pointsGeometry(pos, col)
  }, [lowPower])
  useEffect(() => () => stars.dispose(), [stars])
  useFrame((_, dt) => {
    if (reducedMotion || !planet.current) return
    planet.current.rotation.y += dt * 0.05
  })
  return (
    <group>
      {/* asteroid platform */}
      <mesh position={[0, -1.9, 0]} material={m.rock} castShadow receiveShadow raycast={noRaycast}>
        <cylinderGeometry args={[12.4, 7.5, 3.4, 18, 2]} />
      </mesh>
      <mesh position={[0, -4.6, 0]} rotation={[Math.PI, 0, 0]} material={m.rock} raycast={noRaycast}>
        <coneGeometry args={[7.4, 3.6, 14]} />
      </mesh>
      {ROCKS.map(([x, y, z, r]) => (
        <mesh key={`${x}|${z}`} position={[x, y, z]} rotation={[x, z, 0]} material={m.rock} raycast={noRaycast}>
          <dodecahedronGeometry args={[r, 0]} />
        </mesh>
      ))}
      <group position={[-24, 10, -44]} rotation={[0.25, 0, 0.35]}>
        <group ref={planet}>
          <mesh material={m.planet} raycast={noRaycast}>
            <sphereGeometry args={[8, 48, 32]} />
          </mesh>
        </group>
        <mesh rotation={[-Math.PI / 2 + 0.15, 0, 0]} raycast={noRaycast}>
          <ringGeometry args={[10, 15, 64]} />
          <meshBasicMaterial color="#e8cfa0" transparent opacity={0.45} side={DoubleSide} depthWrite={false} fog={false} />
        </mesh>
      </group>
      <mesh position={[26, 16, -36]} material={m.moon} raycast={noRaycast}>
        <sphereGeometry args={[2.6, 32, 20]} />
      </mesh>
      <GlowPoints geometry={stars} size={2.4} sizeAttenuation={false} />
    </group>
  )
}

// --- snow ------------------------------------------------------------------------------------

let snowParts: {
  ground: MeshStandardMaterial
  pine: MeshStandardMaterial
  cap: MeshStandardMaterial
  bark: MeshStandardMaterial
  foliage: BufferGeometry
  caps: BufferGeometry
  trunk: BufferGeometry
} | null = null

function snowPieces() {
  if (!snowParts) {
    const tiers = [0, 1, 2]
    const foliage = mergeGeometries(tiers.map((i) => new ConeGeometry(1.5 - i * 0.38, 1.7, 9).translate(0, 1.3 + i * 0.95, 0)))
    const caps = mergeGeometries(tiers.map((i) => new ConeGeometry(0.95 - i * 0.25, 0.75, 9).translate(0, 1.85 + i * 0.95, 0)))
    const ground = grainTexture(61, '#eef3f8', '#c3d2e0', '#ffffff')
    ground.repeat.set(12, 12)
    snowParts = {
      ground: new MeshStandardMaterial({ map: ground, roughness: 0.92 }),
      pine: new MeshStandardMaterial({ color: '#1f4d36', roughness: 0.85, flatShading: true }),
      cap: new MeshStandardMaterial({ color: '#f7fbff', roughness: 0.8, flatShading: true }),
      bark: new MeshStandardMaterial({ color: '#4a2f1f', roughness: 0.9 }),
      foliage: foliage ?? new ConeGeometry(1.5, 3, 9),
      caps: caps ?? new ConeGeometry(0.9, 0.7, 9),
      trunk: new CylinderGeometry(0.2, 0.26, 0.9, 7).translate(0, 0.45, 0),
    }
  }
  return snowParts
}

/** Tree placements (x, z, scale, turn): around the clearing, none between the board and the viewer. */
function treeRing(seed: number, n: number): ReadonlyArray<[number, number, number, number]> {
  const rand = rng(seed)
  const out: [number, number, number, number][] = []
  while (out.length < n) {
    const a = rand() * Math.PI * 2
    const r = 15 + rand() * 24
    const x = Math.sin(a) * r
    const z = Math.cos(a) * r
    if (z > -2 && Math.abs(x) < 19) continue
    out.push([x, z, 1.2 + rand() * 1.5, rand() * Math.PI])
  }
  return out
}

const TREES = treeRing(91, 34)

/** Instanced trees: every part is one instanced mesh placed at each of `trees`. */
function Grove({ trees, parts }: { trees: ReadonlyArray<[number, number, number, number]>; parts: ReadonlyArray<[BufferGeometry, MeshStandardMaterial]> }) {
  const refs = useRef<(InstancedMesh | null)[]>([])
  useLayoutEffect(() => {
    const o = new Object3D()
    for (const mesh of refs.current) {
      if (!mesh) continue
      trees.forEach(([x, z, s, turn], i) => {
        o.position.set(x, -0.1, z)
        o.rotation.set(0, turn, 0)
        o.scale.setScalar(s)
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }, [trees])
  return (
    <group>
      {parts.map(([geo, mat], i) => (
        <instancedMesh key={i} ref={(m) => void (refs.current[i] = m)} args={[geo, mat, trees.length]} castShadow raycast={noRaycast} />
      ))}
    </group>
  )
}

function Forest() {
  const p = snowPieces()
  return (
    <Grove
      trees={TREES}
      parts={[
        [p.trunk, p.bark],
        [p.foliage, p.pine],
        [p.caps, p.cap],
      ]}
    />
  )
}

const SNOWMAN: ReadonlyArray<[radius: number, y: number]> = [
  [0.75, 0.6],
  [0.55, 1.6],
  [0.38, 2.38],
]

function Snowman() {
  const p = snowPieces()
  return (
    <group position={[-11.4, -0.1, -10.2]} rotation={[0, 0.6, 0]} scale={1.15}>
      {SNOWMAN.map(([r, y]) => (
        <mesh key={y} position={[0, y, 0]} material={p.cap} castShadow receiveShadow raycast={noRaycast}>
          <sphereGeometry args={[r, 20, 14]} />
        </mesh>
      ))}
      <mesh position={[0, 2.38, 0.42]} rotation={[Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <coneGeometry args={[0.07, 0.4, 8]} />
        <meshStandardMaterial color="#f07a1a" />
      </mesh>
      {[-0.13, 0.13].map((x) => (
        <mesh key={x} position={[x, 2.5, 0.33]} raycast={noRaycast}>
          <sphereGeometry args={[0.045, 8, 6]} />
          <meshStandardMaterial color="#111111" />
        </mesh>
      ))}
      <mesh position={[0, 2.12, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <torusGeometry args={[0.4, 0.08, 8, 20]} />
        <meshStandardMaterial color="#c0262d" />
      </mesh>
    </group>
  )
}

const SNOW_SPREAD = 22
const SNOW_TOP = 14

/** Flakes (or petals) drifting down over the clearing. Frozen in place when motion is reduced. */
function Snowfall({ reducedMotion, lowPower, color, size = 0.22, density = 1 }: { reducedMotion: boolean; lowPower: boolean; color?: string; size?: number; density?: number }) {
  const count = Math.round((lowPower ? 320 : 700) * density)
  const { geometry, seeds } = useMemo(() => {
    const rand = rng(13)
    const pos = new Float32Array(count * 3)
    const sd = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      sd[i * 4] = (rand() - 0.5) * SNOW_SPREAD * 2
      sd[i * 4 + 1] = rand() * SNOW_TOP
      sd[i * 4 + 2] = (rand() - 0.5) * SNOW_SPREAD * 2
      sd[i * 4 + 3] = 0.6 + rand() * 0.8 // fall speed
      pos[i * 3] = sd[i * 4]!
      pos[i * 3 + 1] = sd[i * 4 + 1]!
      pos[i * 3 + 2] = sd[i * 4 + 2]!
    }
    return { geometry: pointsGeometry(pos), seeds: sd }
  }, [count])
  useEffect(() => () => geometry.dispose(), [geometry])
  useFrame(({ clock }) => {
    if (reducedMotion) return
    const attr = geometry.getAttribute('position') as BufferAttribute
    const arr = attr.array as Float32Array
    const t = clock.elapsedTime
    for (let i = 0; i < count; i++) {
      const y = seeds[i * 4 + 1]! - t * seeds[i * 4 + 3]!
      arr[i * 3] = seeds[i * 4]! + Math.sin(t * 0.6 + i) * 0.5
      arr[i * 3 + 1] = ((y % SNOW_TOP) + SNOW_TOP) % SNOW_TOP
      arr[i * 3 + 2] = seeds[i * 4 + 2]! + Math.cos(t * 0.5 + i) * 0.5
    }
    attr.needsUpdate = true
  })
  return <GlowPoints geometry={geometry} size={size} opacity={0.9} color={color} />
}

/** A snowy clearing in a pine forest, with a snowman and falling snow. */
function SnowField({ reducedMotion, lowPower }: { reducedMotion: boolean; lowPower: boolean }) {
  const p = snowPieces()
  return (
    <group>
      <mesh position={[0, -0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} material={p.ground} receiveShadow raycast={noRaycast}>
        <circleGeometry args={[70, 64]} />
      </mesh>
      {/* the board sits on a packed snow mound */}
      <mesh position={[0, -0.2, 0]} material={p.ground} receiveShadow raycast={noRaycast}>
        <cylinderGeometry args={[11.8, 13.2, 0.4, 48]} />
      </mesh>
      <Forest />
      <Snowman />
      <Snowfall reducedMotion={reducedMotion} lowPower={lowPower} />
    </group>
  )
}

// --- cherry blossom garden -------------------------------------------------------------------

let sakuraParts: {
  grass: MeshStandardMaterial
  bark: MeshStandardMaterial
  bloom: MeshStandardMaterial
  bloomLight: MeshStandardMaterial
  stone: MeshStandardMaterial
  trunk: BufferGeometry
  crown: BufferGeometry
  crownTop: BufferGeometry
} | null = null

function sakuraPieces() {
  if (!sakuraParts) {
    const grass = grainTexture(71, '#7fae5a', '#4f7d35', '#b5d98a')
    grass.repeat.set(14, 14)
    const puff = (r: number, x: number, y: number, z: number) => new IcosahedronGeometry(r, 1).translate(x, y, z)
    sakuraParts = {
      grass: new MeshStandardMaterial({ map: grass, roughness: 0.95 }),
      bark: new MeshStandardMaterial({ color: '#4a2f2a', roughness: 0.9 }),
      bloom: new MeshStandardMaterial({ color: '#f7a8c8', roughness: 0.8, flatShading: true }),
      bloomLight: new MeshStandardMaterial({ color: '#ffd6e6', roughness: 0.8, flatShading: true }),
      stone: new MeshStandardMaterial({ color: '#a7a29a', roughness: 0.9, flatShading: true }),
      trunk: new CylinderGeometry(0.18, 0.3, 2.2, 7).translate(0, 1.1, 0),
      crown: mergeGeometries([puff(1.3, 0, 2.8, 0), puff(1, 0.9, 2.5, 0.3), puff(1, -0.8, 2.6, -0.3)]) ?? puff(1.4, 0, 2.8, 0),
      crownTop: mergeGeometries([puff(0.8, 0.3, 3.7, 0.2), puff(0.7, -0.5, 3.5, 0.5)]) ?? puff(0.8, 0, 3.7, 0),
    }
  }
  return sakuraParts
}

const SAKURA_TREES = treeRing(113, 26)

/** Stone lanterns placed beside the board (x, z). */
const LANTERNS: ReadonlyArray<[number, number]> = [
  [-11.5, -9],
  [11.5, -9],
]

function StoneLantern({ x, z }: { x: number; z: number }) {
  const p = sakuraPieces()
  return (
    <group position={[x, -0.1, z]}>
      <mesh position={[0, 0.15, 0]} material={p.stone} castShadow raycast={noRaycast}>
        <cylinderGeometry args={[0.6, 0.7, 0.3, 6]} />
      </mesh>
      <mesh position={[0, 1, 0]} material={p.stone} castShadow raycast={noRaycast}>
        <cylinderGeometry args={[0.2, 0.25, 1.4, 6]} />
      </mesh>
      <mesh position={[0, 1.95, 0]} material={p.stone} raycast={noRaycast}>
        <boxGeometry args={[0.8, 0.6, 0.8]} />
      </mesh>
      <mesh position={[0, 1.95, 0]} raycast={noRaycast}>
        <boxGeometry args={[0.82, 0.3, 0.3]} />
        <meshBasicMaterial color="#ffd27a" toneMapped={false} />
      </mesh>
      <mesh position={[0, 2.5, 0]} material={p.stone} castShadow raycast={noRaycast}>
        <coneGeometry args={[0.85, 0.6, 4]} />
      </mesh>
    </group>
  )
}

/** A garden of blossoming cherry trees, stone lanterns and pink petals drifting down. */
function SakuraGarden({ reducedMotion, lowPower }: { reducedMotion: boolean; lowPower: boolean }) {
  const p = sakuraPieces()
  return (
    <group>
      <mesh position={[0, -0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} material={p.grass} receiveShadow raycast={noRaycast}>
        <circleGeometry args={[70, 64]} />
      </mesh>
      {/* a ring of fallen petals around the board */}
      <mesh position={[0, -0.1, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <ringGeometry args={[9, 13.5, 64]} />
        <meshStandardMaterial color="#f9c4d8" roughness={0.9} transparent opacity={0.75} />
      </mesh>
      <Grove
        trees={SAKURA_TREES}
        parts={[
          [p.trunk, p.bark],
          [p.crown, p.bloom],
          [p.crownTop, p.bloomLight],
        ]}
      />
      {LANTERNS.map(([x, z]) => (
        <StoneLantern key={x} x={x} z={z} />
      ))}
      <Snowfall reducedMotion={reducedMotion} lowPower={lowPower} color="#ff9cc4" size={0.3} density={0.6} />
    </group>
  )
}

// --- desert ----------------------------------------------------------------------------------

let desertParts: { sand: MeshStandardMaterial; dune: MeshStandardMaterial; cactus: MeshStandardMaterial; rock: MeshStandardMaterial; saguaro: BufferGeometry } | null = null

function desertPieces() {
  if (!desertParts) {
    const sand = grainTexture(83, '#e2a964', '#b97a3d', '#f6d39a')
    sand.repeat.set(10, 10)
    const capsule = (r: number, h: number) => new CylinderGeometry(r, r, h, 8).translate(0, h / 2, 0)
    const top = (r: number, y: number) => new SphereGeometry(r, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, y, 0)
    // a saguaro: trunk with two arms bent upward
    const arm = (side: number, y: number, up: number) => [
      new CylinderGeometry(0.22, 0.22, 0.9, 8).rotateZ(Math.PI / 2).translate(side * 0.6, y, 0),
      capsule(0.22, up).translate(side * 1.05, y, 0),
      top(0.22, y + up).translate(side * 1.05, 0, 0),
    ]
    const saguaro = mergeGeometries([capsule(0.38, 4.2), top(0.38, 4.2), ...arm(-1, 1.8, 1.4), ...arm(1, 2.5, 1.1)])
    desertParts = {
      sand: new MeshStandardMaterial({ map: sand, roughness: 0.95 }),
      dune: new MeshStandardMaterial({ color: '#d99a55', roughness: 0.95 }),
      cactus: new MeshStandardMaterial({ color: '#4f7a3a', roughness: 0.8, flatShading: true }),
      rock: new MeshStandardMaterial({ color: '#9c5b3b', roughness: 0.95, flatShading: true }),
      saguaro: saguaro ?? capsule(0.4, 4),
    }
  }
  return desertParts
}

/** Dunes on the horizon (x, z, width, height). */
const DUNES: ReadonlyArray<[number, number, number, number]> = [
  [-34, -40, 26, 6],
  [-6, -52, 34, 9],
  [26, -44, 28, 7],
  [44, -18, 20, 5],
  [-46, -14, 22, 5],
]

/** Cacti (x, z, scale, turn) and mesas (x, z, radius, height). */
const CACTI: ReadonlyArray<[number, number, number, number]> = [
  [-15, -12, 1.2, 0.3],
  [17, -9, 1, 2.1],
  [-21, 2, 0.8, 1.2],
  [22, 6, 1.3, 0.6],
  [6, -20, 0.9, 2.8],
]
const MESAS: ReadonlyArray<[number, number, number, number]> = [
  [-38, -56, 7, 10],
  [40, -60, 9, 13],
]

/** Sand dunes under a setting sun, with cacti and red rock mesas on the horizon. */
function Desert({ reducedMotion }: { reducedMotion: boolean }) {
  const p = desertPieces()
  const sun = useRef<Sprite>(null)
  useFrame(({ clock }) => {
    if (reducedMotion || !sun.current) return
    const k = 1 + Math.sin(clock.elapsedTime * 0.8) * 0.04
    sun.current.scale.set(38 * k, 38 * k, 1)
  })
  return (
    <group>
      <mesh position={[0, -0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} material={p.sand} receiveShadow raycast={noRaycast}>
        <circleGeometry args={[70, 64]} />
      </mesh>
      <mesh position={[0, -0.2, 0]} material={p.sand} receiveShadow raycast={noRaycast}>
        <cylinderGeometry args={[11.8, 13.4, 0.3, 48]} />
      </mesh>
      {DUNES.map(([x, z, w, h]) => (
        <mesh key={`${x}|${z}`} position={[x, -0.5, z]} scale={[w, h, w * 0.45]} material={p.dune} raycast={noRaycast}>
          <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
      ))}
      {MESAS.map(([x, z, r, h]) => (
        <mesh key={`${x}|${z}`} position={[x, h / 2 - 0.5, z]} material={p.rock} raycast={noRaycast}>
          <cylinderGeometry args={[r * 0.8, r, h, 9]} />
        </mesh>
      ))}
      {CACTI.map(([x, z, s, turn]) => (
        <mesh key={`${x}|${z}`} geometry={p.saguaro} position={[x, -0.15, z]} rotation={[0, turn, 0]} scale={s} material={p.cactus} castShadow raycast={noRaycast} />
      ))}
      {/* the low sun behind the dunes */}
      <sprite ref={sun} position={[8, 9, -66]} scale={[38, 38, 1]} raycast={noRaycast}>
        <spriteMaterial map={glowTexture()} color="#ffb347" transparent depthWrite={false} blending={AdditiveBlending} fog={false} toneMapped={false} />
      </sprite>
      <mesh position={[8, 9, -65]} raycast={noRaycast}>
        <circleGeometry args={[5, 48]} />
        <meshBasicMaterial color="#ffd37a" fog={false} toneMapped={false} />
      </mesh>
    </group>
  )
}
