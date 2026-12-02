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
  type InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  type Texture,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SceneTheme } from '../scenes'
import { canvasTexture, glowTexture, rng } from './Scenery'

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
    case 'concert':
      return <ConcertStage reducedMotion={reducedMotion} lowPower={lowPower} />
    case 'space':
      return <SpaceVoid reducedMotion={reducedMotion} lowPower={lowPower} />
    case 'snow':
      return <SnowField reducedMotion={reducedMotion} lowPower={lowPower} />
    default:
      return null
  }
}

/** Points cloud sharing the soft glow sprite, additive and unaffected by fog. */
function GlowPoints({ geometry, size, opacity = 1, sizeAttenuation = true }: { geometry: BufferGeometry; size: number; opacity?: number; sizeAttenuation?: boolean }) {
  return (
    <points geometry={geometry} frustumCulled={false} raycast={noRaycast}>
      <pointsMaterial
        map={glowTexture() as Texture}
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

/** Flat colour sprinkled with fine light and dark grains; tiles seamlessly. */
function grainTexture(seed: number, base: string, dark: string, light: string): CanvasTexture {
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

const LIGHTSTICK = '#ffd21f' // the yellow crown light sticks of the BIGBANG fandom
const STAGE_PURPLE = '#a64dff'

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

let concertMats: {
  floor: MeshStandardMaterial
  stage: MeshStandardMaterial
  truss: MeshStandardMaterial
  screen: MeshBasicMaterial
  beams: MeshBasicMaterial[]
} | null = null

function concertMaterials() {
  if (!concertMats) {
    // LED wall content, 3:1 like the wall itself
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 400
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const W = canvas.width
      const H = canvas.height
      const g = ctx.createLinearGradient(0, 0, W, 0)
      g.addColorStop(0, '#3a0b5e')
      g.addColorStop(0.5, '#140326')
      g.addColorStop(1, '#3a0b5e')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      const glow = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.45)
      glow.addColorStop(0, 'rgba(255,210,31,0.35)')
      glow.addColorStop(1, 'rgba(255,210,31,0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = LIGHTSTICK
      ctx.shadowColor = LIGHTSTICK
      ctx.shadowBlur = 24
      drawCrown(ctx, W / 2, 92, 110)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '900 120px "Arial Black", Impact, sans-serif'
      ctx.fillText('GD & BIGBANG', W / 2, 225)
      ctx.shadowBlur = 0
      ctx.font = '700 40px Arial, sans-serif'
      ctx.fillStyle = '#f3e6ff'
      ctx.fillText('LIVE IN CONCERT', W / 2, 330)
      // LED pixel grid
      ctx.fillStyle = 'rgba(0,0,0,0.3)'
      for (let i = 0; i < W; i += 6) ctx.fillRect(i, 0, 1.5, H)
      for (let i = 0; i < H; i += 6) ctx.fillRect(0, i, W, 1.5)
    }
    const screen = new CanvasTexture(canvas)
    screen.colorSpace = 'srgb'
    screen.anisotropy = 4
    const beamFade = canvasTexture(64, (c, s) => {
      const fade = c.createLinearGradient(0, 0, 0, s)
      fade.addColorStop(0, '#ffffff')
      fade.addColorStop(0.55, '#5a5a5a')
      fade.addColorStop(1, '#000000')
      c.fillStyle = fade
      c.fillRect(0, 0, s, s)
    })
    const beam = (color: string) =>
      new MeshBasicMaterial({ color, alphaMap: beamFade, transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false, toneMapped: false })
    concertMats = {
      floor: new MeshStandardMaterial({ color: '#0d0814', roughness: 0.35, metalness: 0.4 }),
      stage: new MeshStandardMaterial({ color: '#16101e', roughness: 0.25, metalness: 0.55 }),
      truss: new MeshStandardMaterial({ color: '#3a3842', roughness: 0.4, metalness: 0.8 }),
      screen: new MeshBasicMaterial({ map: screen, toneMapped: false, fog: false }),
      beams: [beam(LIGHTSTICK), beam(STAGE_PURPLE), beam('#ffffff'), beam('#ff4fd8')],
    }
  }
  return concertMats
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

/** Yellow light sticks waved by the crowd around the stage, rippling in a slow wave. */
function Crowd({ reducedMotion, lowPower }: { reducedMotion: boolean; lowPower: boolean }) {
  const count = lowPower ? 700 : 1600
  const { geometry, base } = useMemo(() => {
    const rand = rng(77)
    const pos = new Float32Array(count * 3)
    const col = new Float32Array(count * 3)
    const yellow = new Color(LIGHTSTICK)
    const white = new Color('#fff6d0')
    const purple = new Color(STAGE_PURPLE)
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
      const c = rand() < 0.86 ? yellow : rand() < 0.6 ? white : purple
      col[i * 3] = c.r
      col[i * 3 + 1] = c.g
      col[i * 3 + 2] = c.b
      i++
    }
    return { geometry: pointsGeometry(pos, col), base: pos.slice() }
  }, [count])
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
function Beams({ reducedMotion }: { reducedMotion: boolean }) {
  const m = concertMaterials()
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

const RIM_A = new Color(LIGHTSTICK)
const RIM_B = new Color(STAGE_PURPLE)

/** Concert stage: the board on a riser lit by moving beams, an LED wall and a sea of light sticks. */
function ConcertStage({ reducedMotion, lowPower }: { reducedMotion: boolean; lowPower: boolean }) {
  const m = concertMaterials()
  const ring = useRef<MeshBasicMaterial>(null)
  useFrame(({ clock }) => {
    const t = reducedMotion ? 0 : clock.elapsedTime
    // the LED rim pulses between gold and violet; the walls breathe with it
    const k = (Math.sin(t * 1.6) + 1) / 2
    ring.current?.color.lerpColors(RIM_A, RIM_B, k)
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
        <meshBasicMaterial ref={ring} color={LIGHTSTICK} toneMapped={false} />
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
      <Beams reducedMotion={reducedMotion} />
      <Crowd reducedMotion={reducedMotion} lowPower={lowPower} />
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

/** Pine tree placements (x, z, scale, turn): around the clearing, none between the board and the viewer. */
const TREES: ReadonlyArray<[number, number, number, number]> = (() => {
  const rand = rng(91)
  const out: [number, number, number, number][] = []
  while (out.length < 34) {
    const a = rand() * Math.PI * 2
    const r = 15 + rand() * 24
    const x = Math.sin(a) * r
    const z = Math.cos(a) * r
    if (z > -2 && Math.abs(x) < 19) continue
    out.push([x, z, 1.2 + rand() * 1.5, rand() * Math.PI])
  }
  return out
})()

function Forest() {
  const p = snowPieces()
  const refs = useRef<(InstancedMesh | null)[]>([])
  useLayoutEffect(() => {
    const o = new Object3D()
    for (const mesh of refs.current) {
      if (!mesh) continue
      TREES.forEach(([x, z, s, turn], i) => {
        o.position.set(x, -0.1, z)
        o.rotation.set(0, turn, 0)
        o.scale.setScalar(s)
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }, [])
  const parts: [BufferGeometry, MeshStandardMaterial][] = [
    [p.trunk, p.bark],
    [p.foliage, p.pine],
    [p.caps, p.cap],
  ]
  return (
    <group>
      {parts.map(([geo, mat], i) => (
        <instancedMesh key={i} ref={(m) => void (refs.current[i] = m)} args={[geo, mat, TREES.length]} castShadow raycast={noRaycast} />
      ))}
    </group>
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

/** Flakes drifting down over the clearing. Frozen in place when motion is reduced. */
function Snowfall({ reducedMotion, lowPower }: { reducedMotion: boolean; lowPower: boolean }) {
  const count = lowPower ? 320 : 700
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
  return <GlowPoints geometry={geometry} size={0.22} opacity={0.9} />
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
