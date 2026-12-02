// Indoor backdrops of the 3D Ludo board (the room's cosmetic `scene` setting): a prison block, a
// hospital ward and an abandoned house. Each one is a three-walled room (no front wall and no
// ceiling, so the orbit camera never clips through anything) with the board on a table in the
// middle and themed props along the walls.
//
// Same rules as ./Backdrops: everything is procedural, materials are built once per module and
// shared, nothing takes pointer events, and animations stop when the user prefers reduced motion.
import { useFrame } from '@react-three/fiber'
import { type Ref, useLayoutEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  type CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  type Group,
  type InstancedMesh,
  type Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  type PointLight,
  RepeatWrapping,
  type Sprite,
} from 'three'
import { canvasTexture, glowTexture, grainTexture, rng } from './Scenery'

const noRaycast = () => null

const FLOOR_Y = -3.2
const WALL_H = 18
const BACK_Z = -22
const SIDE_X = 26
const FRONT_Z = 34
const DEPTH = FRONT_Z - BACK_Z
const MID_Z = (BACK_Z + FRONT_Z) / 2

/** Tiles horizontally only: the texture spans the full wall height. */
function wallTexture(seed: number, draw: (ctx: CanvasRenderingContext2D, s: number, rand: () => number) => void, repeatX: number): CanvasTexture {
  const tex = canvasTexture(256, (ctx, s) => draw(ctx, s, rng(seed)))
  tex.wrapS = RepeatWrapping
  tex.repeat.set(repeatX, 1)
  return tex
}

/** Calls `draw` at the tile offsets around a shape so anything crossing an edge wraps seamlessly. */
function wrapped(s: number, draw: (dx: number, dy: number) => void): void {
  for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) draw(dx, dy)
}

/** Floor plus back and side walls of the room. */
function Shell({ floor, wall }: { floor: Material; wall: Material }) {
  return (
    <group>
      <mesh position={[0, FLOOR_Y, MID_Z]} rotation={[-Math.PI / 2, 0, 0]} material={floor} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[SIDE_X * 2, DEPTH]} />
      </mesh>
      <mesh position={[0, FLOOR_Y + WALL_H / 2, BACK_Z]} material={wall} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[SIDE_X * 2, WALL_H]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * SIDE_X, FLOOR_Y + WALL_H / 2, MID_Z]} rotation={[0, (-side * Math.PI) / 2, 0]} material={wall} receiveShadow raycast={noRaycast}>
          <planeGeometry args={[DEPTH, WALL_H]} />
        </mesh>
      ))}
    </group>
  )
}

const DESK = 17.4
const DESK_LEGS: ReadonlyArray<[number, number]> = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
]

/** The table the board stands on: its top is just under the board's plinth. */
function Desk({ top, leg }: { top: Material; leg: Material }) {
  const legH = -0.45 - FLOOR_Y
  const c = DESK / 2 - 0.7
  return (
    <group>
      <mesh position={[0, -0.25, 0]} material={top} castShadow receiveShadow raycast={noRaycast}>
        <boxGeometry args={[DESK, 0.4, DESK]} />
      </mesh>
      {DESK_LEGS.map(([sx, sz]) => (
        <mesh key={`${sx}|${sz}`} position={[sx * c, FLOOR_Y + legH / 2, sz * c]} material={leg} castShadow raycast={noRaycast}>
          <boxGeometry args={[0.5, legH, 0.5]} />
        </mesh>
      ))}
    </group>
  )
}

/** Glowing bulb sprite (additive, unaffected by fog). */
function Glow({ color, size, spriteRef }: { color: string; size: number; spriteRef?: Ref<Sprite> }) {
  return (
    <sprite ref={spriteRef} scale={[size, size, 1]} raycast={noRaycast}>
      <spriteMaterial map={glowTexture()} color={color} transparent depthWrite={false} blending={AdditiveBlending} fog={false} toneMapped={false} />
    </sprite>
  )
}

// --- prison ----------------------------------------------------------------------------------

let prisonMats: {
  floor: MeshStandardMaterial
  wall: MeshStandardMaterial
  concrete: MeshStandardMaterial
  steel: MeshStandardMaterial
  bars: MeshStandardMaterial
  mattress: MeshStandardMaterial
  blanket: MeshStandardMaterial
  tally: MeshBasicMaterial
} | null = null

function prisonMaterials() {
  if (!prisonMats) {
    const floor = grainTexture(201, '#6e706b', '#3f413d', '#9a9c96')
    floor.repeat.set(10, 10)
    // cinder blocks, the lower part painted institutional green, with damp stains
    const wall = wallTexture(
      203,
      (ctx, s, rand) => {
        const rows = 16
        const cols = 4
        const bh = s / rows
        const bw = s / cols
        for (let r = 0; r < rows; r++) {
          const painted = r >= 10
          for (let c = -1; c < cols; c++) {
            const x = c * bw + (r % 2 ? bw / 2 : 0)
            ctx.fillStyle = painted ? '#5f7a66' : '#8d8f88'
            ctx.fillRect(x, r * bh, bw, bh)
            ctx.globalAlpha = rand() * 0.12
            ctx.fillStyle = rand() > 0.5 ? '#000000' : '#ffffff'
            ctx.fillRect(x, r * bh, bw, bh)
            ctx.globalAlpha = 1
            ctx.strokeStyle = 'rgba(30,30,28,0.55)'
            ctx.lineWidth = 2
            ctx.strokeRect(x, r * bh, bw, bh)
          }
        }
        ctx.fillStyle = '#2f4436'
        ctx.fillRect(0, 10 * bh - 3, s, 4)
        for (let i = 0; i < 6; i++) {
          const x = rand() * s
          const w = 10 + rand() * 30
          const g = ctx.createLinearGradient(0, 0, 0, s * 0.7)
          g.addColorStop(0, 'rgba(40,36,24,0.35)')
          g.addColorStop(1, 'rgba(40,36,24,0)')
          ctx.fillStyle = g
          wrapped(s, (dx) => ctx.fillRect(x + dx, 0, w, s * 0.7))
        }
      },
      10,
    )
    // chalk tally marks on a cell wall: groups of four struck through
    const tally = canvasTexture(256, (ctx, s) => {
      const rand = rng(207)
      ctx.clearRect(0, 0, s, s)
      ctx.strokeStyle = 'rgba(240,238,228,0.85)'
      ctx.lineWidth = 3
      ctx.lineCap = 'round'
      for (let g = 0; g < 14; g++) {
        const gx = 14 + (g % 5) * 48
        const gy = 20 + Math.floor(g / 5) * 78
        for (let i = 0; i < 4; i++) {
          ctx.beginPath()
          ctx.moveTo(gx + i * 8 + rand() * 2, gy + rand() * 3)
          ctx.lineTo(gx + i * 8 + rand() * 3, gy + 50 + rand() * 3)
          ctx.stroke()
        }
        ctx.beginPath()
        ctx.moveTo(gx - 5, gy + 40)
        ctx.lineTo(gx + 32, gy + 10)
        ctx.stroke()
      }
    })
    prisonMats = {
      floor: new MeshStandardMaterial({ map: floor, roughness: 0.9 }),
      wall: new MeshStandardMaterial({ map: wall, roughness: 0.92 }),
      concrete: new MeshStandardMaterial({ color: '#7d7f78', roughness: 0.9 }),
      steel: new MeshStandardMaterial({ color: '#6c7176', roughness: 0.45, metalness: 0.7 }),
      bars: new MeshStandardMaterial({ color: '#3d4247', roughness: 0.35, metalness: 0.85 }),
      mattress: new MeshStandardMaterial({ color: '#b8b29c', roughness: 0.95 }),
      blanket: new MeshStandardMaterial({ color: '#56606e', roughness: 0.95 }),
      tally: new MeshBasicMaterial({ map: tally, transparent: true, depthWrite: false }),
    }
  }
  return prisonMats
}

const CELL_Z = -17 // the barred front of the cells along the back wall
const BAR_H = 11
const BAR_X: ReadonlyArray<number> = Array.from({ length: 89 }, (_, i) => -24.2 + i * 0.55).filter((x) => Math.abs(Math.abs(x) - 8) > 0.45)
const BAR_GEO = new CylinderGeometry(0.06, 0.06, BAR_H, 6)

function CellBars() {
  const m = prisonMaterials()
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const o = new Object3D()
    BAR_X.forEach((x, i) => {
      o.position.set(x, FLOOR_Y + BAR_H / 2, CELL_Z)
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [])
  return (
    <group>
      <instancedMesh ref={ref} args={[BAR_GEO, m.bars, BAR_X.length]} castShadow raycast={noRaycast} />
      {[0.4, 5.5, BAR_H - 0.3].map((y) => (
        <mesh key={y} position={[0, FLOOR_Y + y, CELL_Z]} material={m.bars} raycast={noRaycast}>
          <boxGeometry args={[SIDE_X * 2, 0.22, 0.16]} />
        </mesh>
      ))}
      {/* concrete lintel above the bars and the walls between the cells */}
      <mesh position={[0, FLOOR_Y + (BAR_H + WALL_H) / 2, CELL_Z]} material={m.wall} raycast={noRaycast}>
        <boxGeometry args={[SIDE_X * 2, WALL_H - BAR_H, 0.6]} />
      </mesh>
      {[-8, 8].map((x) => (
        <mesh key={x} position={[x, FLOOR_Y + WALL_H / 2, (CELL_Z + BACK_Z) / 2]} material={m.concrete} raycast={noRaycast}>
          <boxGeometry args={[0.7, WALL_H, CELL_Z - BACK_Z - 0.2]} />
        </mesh>
      ))}
    </group>
  )
}

const BUNK_POSTS: ReadonlyArray<[number, number]> = [
  [-2.6, -0.9],
  [2.6, -0.9],
  [-2.6, 0.9],
  [2.6, 0.9],
]

/** Steel bunk bed against a cell's back wall. */
function Bunk({ x }: { x: number }) {
  const m = prisonMaterials()
  return (
    <group position={[x, FLOOR_Y, BACK_Z + 1.2]}>
      {BUNK_POSTS.map(([px, pz]) => (
        <mesh key={`${px}|${pz}`} position={[px, 3, pz]} material={m.steel} raycast={noRaycast}>
          <boxGeometry args={[0.16, 6, 0.16]} />
        </mesh>
      ))}
      {[1.4, 4.4].map((y) => (
        <group key={y} position={[0, y, 0]}>
          <mesh material={m.steel} raycast={noRaycast}>
            <boxGeometry args={[5.4, 0.18, 2]} />
          </mesh>
          <mesh position={[0, 0.27, 0]} material={m.mattress} raycast={noRaycast}>
            <boxGeometry args={[5.1, 0.36, 1.8]} />
          </mesh>
          <mesh position={[0.9, 0.5, 0.05]} material={m.blanket} raycast={noRaycast}>
            <boxGeometry args={[3.2, 0.12, 1.85]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** Shaded bulb hanging from a cord, swaying a little. */
function HangingLamp({ x, z, phase, reducedMotion }: { x: number; z: number; phase: number; reducedMotion: boolean }) {
  const pivot = useRef<Group>(null)
  const drop = 5.5
  useFrame(({ clock }) => {
    if (reducedMotion || !pivot.current) return
    pivot.current.rotation.z = Math.sin(clock.elapsedTime * 0.9 + phase) * 0.06
    pivot.current.rotation.x = Math.sin(clock.elapsedTime * 0.7 + phase) * 0.04
  })
  return (
    <group ref={pivot} position={[x, FLOOR_Y + WALL_H, z]}>
      <mesh position={[0, -drop / 2, 0]} raycast={noRaycast}>
        <cylinderGeometry args={[0.03, 0.03, drop, 4]} />
        <meshStandardMaterial color="#1b1b1b" />
      </mesh>
      <mesh position={[0, -drop - 0.2, 0]} raycast={noRaycast}>
        <cylinderGeometry args={[0.25, 1, 0.7, 16, 1, true]} />
        <meshStandardMaterial color="#2f4436" side={DoubleSide} metalness={0.5} roughness={0.5} />
      </mesh>
      <group position={[0, -drop - 0.6, 0]}>
        <mesh raycast={noRaycast}>
          <sphereGeometry args={[0.28, 16, 12]} />
          <meshBasicMaterial color="#fff0b8" toneMapped={false} />
        </mesh>
        <Glow color="#ffd98a" size={4} />
      </group>
    </group>
  )
}

/** High barred window letting in cold moonlight. */
function PrisonWindow() {
  const m = prisonMaterials()
  return (
    <group position={[-SIDE_X + 0.05, FLOOR_Y + 13, -4]} rotation={[0, Math.PI / 2, 0]}>
      <mesh raycast={noRaycast}>
        <planeGeometry args={[4.4, 2.6]} />
        <meshBasicMaterial color="#9fb8d8" toneMapped={false} />
      </mesh>
      {[-1.6, -0.8, 0, 0.8, 1.6].map((x) => (
        <mesh key={x} position={[x, 0, 0.1]} material={m.bars} raycast={noRaycast}>
          <boxGeometry args={[0.12, 2.6, 0.12]} />
        </mesh>
      ))}
    </group>
  )
}

/** A cell block: barred cells along the back wall, a steel table under a pair of hanging bulbs. */
export function Prison({ reducedMotion }: { reducedMotion: boolean }) {
  const m = prisonMaterials()
  return (
    <group>
      <Shell floor={m.floor} wall={m.wall} />
      <Desk top={m.steel} leg={m.steel} />
      <CellBars />
      <Bunk x={-16} />
      <Bunk x={16} />
      <mesh position={[-2, FLOOR_Y + 6.5, BACK_Z + 0.05]} material={m.tally} raycast={noRaycast}>
        <planeGeometry args={[5, 5]} />
      </mesh>
      <PrisonWindow />
      <HangingLamp x={-12} z={-5} phase={0} reducedMotion={reducedMotion} />
      <HangingLamp x={12} z={-5} phase={1.7} reducedMotion={reducedMotion} />
    </group>
  )
}

// --- hospital --------------------------------------------------------------------------------

let hospitalMats: {
  floor: MeshStandardMaterial
  wall: MeshStandardMaterial
  white: MeshStandardMaterial
  metal: MeshStandardMaterial
  sheet: MeshStandardMaterial
  blanket: MeshStandardMaterial
  curtain: MeshStandardMaterial
  bag: MeshStandardMaterial
  ecg: MeshBasicMaterial
  sign: MeshBasicMaterial
} | null = null

function hospitalMaterials() {
  if (!hospitalMats) {
    const floor = canvasTexture(
      256,
      (ctx, s) => {
        const rand = rng(301)
        const n = 4
        const t = s / n
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            ctx.fillStyle = (r + c) % 2 ? '#e4ebee' : '#d5e0e4'
            ctx.fillRect(c * t, r * t, t, t)
            ctx.globalAlpha = 0.1
            for (let i = 0; i < 40; i++) {
              ctx.fillStyle = rand() > 0.5 ? '#9fb0b6' : '#ffffff'
              ctx.fillRect(c * t + rand() * t, r * t + rand() * t, 2, 2)
            }
            ctx.globalAlpha = 1
          }
        }
        ctx.strokeStyle = '#aab8bd'
        ctx.lineWidth = 2
        for (let i = 0; i <= n; i++) {
          ctx.beginPath()
          ctx.moveTo(i * t, 0)
          ctx.lineTo(i * t, s)
          ctx.moveTo(0, i * t)
          ctx.lineTo(s, i * t)
          ctx.stroke()
        }
      },
      true,
    )
    floor.repeat.set(9, 10)
    // off-white above, mint below, with a hand rail along the join
    const wall = wallTexture(
      303,
      (ctx, s, rand) => {
        ctx.fillStyle = '#f1f4f2'
        ctx.fillRect(0, 0, s, s)
        ctx.fillStyle = '#a9d8c8'
        ctx.fillRect(0, s * 0.68, s, s * 0.32)
        ctx.fillStyle = '#6e9f90'
        ctx.fillRect(0, s * 0.66, s, 7)
        ctx.fillStyle = 'rgba(255,255,255,0.6)'
        ctx.fillRect(0, s * 0.66, s, 2)
        ctx.fillStyle = '#d9e3df'
        ctx.fillRect(0, s - 6, s, 6)
        ctx.globalAlpha = 0.05
        for (let i = 0; i < 1500; i++) {
          ctx.fillStyle = rand() > 0.5 ? '#7f8f8a' : '#ffffff'
          ctx.fillRect(rand() * s, rand() * s, 2, 2)
        }
        ctx.globalAlpha = 1
      },
      10,
    )
    // heart monitor trace, two beats per tile; scrolled sideways each frame
    const ecg = canvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#031a12'
      ctx.fillRect(0, 0, s, s)
      ctx.strokeStyle = 'rgba(60,200,120,0.18)'
      ctx.lineWidth = 1
      for (let i = 0; i < s; i += 16) {
        ctx.beginPath()
        ctx.moveTo(i, 0)
        ctx.lineTo(i, s)
        ctx.moveTo(0, i)
        ctx.lineTo(s, i)
        ctx.stroke()
      }
      const y = s * 0.55
      ctx.strokeStyle = '#4dff9a'
      ctx.shadowColor = '#4dff9a'
      ctx.shadowBlur = 8
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(0, y)
      for (const o of [0, s / 2]) {
        ctx.lineTo(o + 40, y)
        ctx.quadraticCurveTo(o + 48, y - 14, o + 56, y)
        ctx.lineTo(o + 66, y)
        ctx.lineTo(o + 72, y + 12)
        ctx.lineTo(o + 80, y - 80)
        ctx.lineTo(o + 88, y + 26)
        ctx.lineTo(o + 94, y)
        ctx.lineTo(o + 104, y)
        ctx.quadraticCurveTo(o + 112, y - 20, o + 122, y)
        ctx.lineTo(o + s / 2, y)
      }
      ctx.stroke()
    })
    ecg.wrapS = RepeatWrapping
    const sign = canvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, s, s)
      ctx.fillStyle = '#16a34a'
      ctx.fillRect(s * 0.38, s * 0.14, s * 0.24, s * 0.72)
      ctx.fillRect(s * 0.14, s * 0.38, s * 0.72, s * 0.24)
    })
    hospitalMats = {
      floor: new MeshStandardMaterial({ map: floor, roughness: 0.3, metalness: 0.05 }),
      wall: new MeshStandardMaterial({ map: wall, roughness: 0.85 }),
      white: new MeshStandardMaterial({ color: '#eef2f4', roughness: 0.4 }),
      metal: new MeshStandardMaterial({ color: '#b9c2c8', roughness: 0.3, metalness: 0.8 }),
      sheet: new MeshStandardMaterial({ color: '#f7f9fa', roughness: 0.9 }),
      blanket: new MeshStandardMaterial({ color: '#8fc1e3', roughness: 0.9 }),
      curtain: new MeshStandardMaterial({ color: '#9fd3e0', roughness: 0.9, side: DoubleSide }),
      bag: new MeshStandardMaterial({ color: '#e3f4ff', roughness: 0.1, transparent: true, opacity: 0.7 }),
      ecg: new MeshBasicMaterial({ map: ecg, toneMapped: false }),
      sign: new MeshBasicMaterial({ map: sign, toneMapped: false }),
    }
  }
  return hospitalMats
}

const BED_LEGS: ReadonlyArray<[number, number]> = [
  [-1.05, -2.3],
  [1.05, -2.3],
  [-1.05, 2.3],
  [1.05, 2.3],
]

/** Ward bed, head against the back wall, with an IV stand beside it. */
function WardBed({ x, ivSide }: { x: number; ivSide: number }) {
  const m = hospitalMaterials()
  return (
    <group position={[x, FLOOR_Y, BACK_Z + 4.4]} scale={1.5}>
      {BED_LEGS.map(([lx, lz]) => (
        <mesh key={`${lx}|${lz}`} position={[lx, 0.75, lz]} material={m.metal} raycast={noRaycast}>
          <cylinderGeometry args={[0.06, 0.06, 1.5, 6]} />
        </mesh>
      ))}
      <mesh position={[0, 1.55, 0]} material={m.metal} raycast={noRaycast}>
        <boxGeometry args={[2.4, 0.2, 5.2]} />
      </mesh>
      <mesh position={[0, 1.88, 0]} material={m.sheet} castShadow raycast={noRaycast}>
        <boxGeometry args={[2.2, 0.45, 5]} />
      </mesh>
      <mesh position={[0, 2.22, -1.95]} material={m.sheet} raycast={noRaycast}>
        <boxGeometry args={[1.6, 0.3, 0.8]} />
      </mesh>
      <mesh position={[0, 2.16, 0.8]} material={m.blanket} raycast={noRaycast}>
        <boxGeometry args={[2.3, 0.12, 3.2]} />
      </mesh>
      <mesh position={[0, 2.4, -2.6]} material={m.white} raycast={noRaycast}>
        <boxGeometry args={[2.4, 1.7, 0.14]} />
      </mesh>
      <mesh position={[0, 2.05, 2.6]} material={m.white} raycast={noRaycast}>
        <boxGeometry args={[2.4, 1, 0.14]} />
      </mesh>
      <group position={[ivSide * 1.8, 0, -1.6]}>
        <mesh position={[0, 0.04, 0]} material={m.metal} raycast={noRaycast}>
          <cylinderGeometry args={[0.45, 0.45, 0.08, 12]} />
        </mesh>
        <mesh position={[0, 2.2, 0]} material={m.metal} raycast={noRaycast}>
          <cylinderGeometry args={[0.035, 0.035, 4.4, 6]} />
        </mesh>
        <mesh position={[0, 4.4, 0]} material={m.metal} raycast={noRaycast}>
          <boxGeometry args={[0.9, 0.05, 0.05]} />
        </mesh>
        <mesh position={[0.3, 3.9, 0]} material={m.bag} raycast={noRaycast}>
          <boxGeometry args={[0.45, 0.7, 0.14]} />
        </mesh>
      </group>
    </group>
  )
}

/** Bedside monitor on a stand with a scrolling heartbeat. */
function Monitor({ x, reducedMotion }: { x: number; reducedMotion: boolean }) {
  const m = hospitalMaterials()
  useFrame((_, dt) => {
    const map = m.ecg.map
    if (reducedMotion || !map) return
    map.offset.x = (map.offset.x + dt * 0.35) % 1
  })
  return (
    <group position={[x, FLOOR_Y, BACK_Z + 2]}>
      <mesh position={[0, 3, 0]} material={m.metal} raycast={noRaycast}>
        <cylinderGeometry args={[0.07, 0.07, 6, 6]} />
      </mesh>
      <mesh position={[0, 0.05, 0]} material={m.metal} raycast={noRaycast}>
        <cylinderGeometry args={[0.7, 0.7, 0.1, 12]} />
      </mesh>
      <mesh position={[0, 6.4, 0]} raycast={noRaycast}>
        <boxGeometry args={[2.6, 1.9, 0.4]} />
        <meshStandardMaterial color="#2b3236" roughness={0.5} />
      </mesh>
      <mesh position={[0, 6.4, 0.21]} material={m.ecg} raycast={noRaycast}>
        <planeGeometry args={[2.3, 1.6]} />
      </mesh>
    </group>
  )
}

const CURTAIN_LEN = 9

/** Privacy curtain hanging in folds from a ceiling rail, running out from the back wall. */
function Curtain({ x }: { x: number }) {
  const m = hospitalMaterials()
  const geo = useMemo(() => {
    const g = new PlaneGeometry(CURTAIN_LEN, 10, 48, 1)
    const pos = g.getAttribute('position')
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 3.2) * 0.25)
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <group position={[x, FLOOR_Y, BACK_Z + CURTAIN_LEN / 2]}>
      <mesh position={[0, 11.5, 0]} material={m.metal} raycast={noRaycast}>
        <boxGeometry args={[0.12, 0.12, CURTAIN_LEN + 0.4]} />
      </mesh>
      <mesh geometry={geo} position={[0, 6.4, 0]} rotation={[0, Math.PI / 2, 0]} material={m.curtain} castShadow raycast={noRaycast} />
    </group>
  )
}

/** A ward: two beds along the back wall, curtains, a heart monitor and a glass medicine cabinet. */
export function Hospital({ reducedMotion }: { reducedMotion: boolean }) {
  const m = hospitalMaterials()
  return (
    <group>
      <Shell floor={m.floor} wall={m.wall} />
      <Desk top={m.white} leg={m.metal} />
      <WardBed x={-16} ivSide={-1} />
      <WardBed x={16} ivSide={1} />
      <Monitor x={10.5} reducedMotion={reducedMotion} />
      <Curtain x={-9.5} />
      <Curtain x={21.5} />
      {/* medicine cabinet with a glass door, and the green cross above it */}
      <group position={[0, FLOOR_Y, BACK_Z + 0.8]}>
        <mesh position={[0, 3.2, 0]} material={m.white} raycast={noRaycast}>
          <boxGeometry args={[4.4, 6.4, 1.4]} />
        </mesh>
        <mesh position={[0, 3.6, 0.71]} raycast={noRaycast}>
          <planeGeometry args={[3.8, 5]} />
          <meshStandardMaterial color="#bfe6f2" roughness={0.05} metalness={0.3} />
        </mesh>
        {[2.2, 3.8, 5.2].map((y) => (
          <mesh key={y} position={[0, y, 0.72]} material={m.white} raycast={noRaycast}>
            <boxGeometry args={[3.8, 0.08, 0.02]} />
          </mesh>
        ))}
        <mesh position={[0, 9, -0.7]} material={m.sign} raycast={noRaycast}>
          <planeGeometry args={[2.6, 2.6]} />
        </mesh>
      </group>
    </group>
  )
}

// --- abandoned house -------------------------------------------------------------------------

let hauntedMats: {
  floor: MeshStandardMaterial
  wall: MeshStandardMaterial
  wood: MeshStandardMaterial
  sheet: MeshStandardMaterial
  wax: MeshStandardMaterial
  web: MeshBasicMaterial
  view: MeshBasicMaterial
  portrait: MeshBasicMaterial
  shaft: MeshBasicMaterial
  ghost: MeshBasicMaterial
} | null = null

function hauntedFloor(): CanvasTexture {
  // warped dark floorboards with gaps, nails and stains
  return canvasTexture(
    256,
    (ctx, s) => {
      const rand = rng(401)
      const n = 6
      const w = s / n
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = `hsl(25, 30%, ${20 + rand() * 14}%)`
        ctx.fillRect(i * w, 0, w, s)
        ctx.globalAlpha = 0.15
        for (let k = 0; k < 14; k++) {
          ctx.strokeStyle = rand() > 0.5 ? '#1a0f08' : '#6b4a30'
          const x = i * w + rand() * w
          ctx.beginPath()
          ctx.moveTo(x, 0)
          ctx.bezierCurveTo(x + 3, s * 0.3, x - 3, s * 0.6, x + 1, s)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
        ctx.fillStyle = '#0b0603'
        ctx.fillRect(i * w, 0, 2, s)
        const seam = rand() * s
        ctx.fillRect(i * w, seam, w, 2)
        ctx.fillStyle = '#5a5048'
        for (const y of [seam - 6, seam + 8]) {
          ctx.fillRect(i * w + 6, y, 3, 3)
          ctx.fillRect(i * w + w - 9, y, 3, 3)
        }
      }
      ctx.fillStyle = 'rgba(10,6,2,0.3)'
      for (let i = 0; i < 5; i++) {
        const x = rand() * s
        const y = rand() * s
        const r = 10 + rand() * 30
        const tilt = rand()
        wrapped(s, (dx, dy) => {
          ctx.beginPath()
          ctx.ellipse(x + dx, y + dy, r, r * 0.6, tilt, 0, Math.PI * 2)
          ctx.fill()
        })
      }
    },
    true,
  )
}

function hauntedWall(): CanvasTexture {
  // faded damask wallpaper, damp stains running down, patches peeled to the plaster, cracks
  return wallTexture(
    403,
    (ctx, s, rand) => {
      ctx.fillStyle = '#3b3245'
      ctx.fillRect(0, 0, s, s)
      ctx.fillStyle = 'rgba(160,140,175,0.16)'
      for (let y = 0; y < s; y += 32) {
        for (let x = (y / 32) % 2 ? 16 : 0; x < s + 16; x += 32) {
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + 8, y + 12)
          ctx.lineTo(x, y + 24)
          ctx.lineTo(x - 8, y + 12)
          ctx.closePath()
          ctx.fill()
        }
      }
      for (let i = 0; i < 5; i++) {
        const x = rand() * s
        const w = 16 + rand() * 40
        const h = s * (0.3 + rand() * 0.5)
        const g = ctx.createLinearGradient(0, 0, 0, h)
        g.addColorStop(0, 'rgba(60,45,25,0.55)')
        g.addColorStop(1, 'rgba(60,45,25,0)')
        ctx.fillStyle = g
        wrapped(s, (dx) => ctx.fillRect(x + dx, 0, w, h))
      }
      ctx.fillStyle = '#8a8070'
      for (let i = 0; i < 4; i++) {
        const cx = rand() * s
        const cy = s * 0.2 + rand() * s * 0.6
        const pts = Array.from({ length: 9 }, (_, k) => {
          const a = (k / 9) * Math.PI * 2
          const r = 10 + rand() * 22
          return [Math.cos(a) * r, Math.sin(a) * r * 1.4] as const
        })
        wrapped(s, (dx) => {
          ctx.beginPath()
          pts.forEach(([px, py], k) => (k ? ctx.lineTo(cx + dx + px, cy + py) : ctx.moveTo(cx + dx + px, cy + py)))
          ctx.closePath()
          ctx.fill()
        })
      }
      ctx.strokeStyle = 'rgba(15,10,12,0.7)'
      ctx.lineWidth = 1.5
      for (let i = 0; i < 4; i++) {
        let x = rand() * s
        let y = rand() * s * 0.5
        ctx.beginPath()
        ctx.moveTo(x, y)
        for (let k = 0; k < 6; k++) {
          x += (rand() - 0.5) * 24
          y += 10 + rand() * 16
          ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
      ctx.fillStyle = '#1c1410'
      ctx.fillRect(0, s - 10, s, 10)
    },
    8,
  )
}

function hauntedMaterials() {
  if (!hauntedMats) {
    const floor = hauntedFloor()
    floor.repeat.set(9, 10)
    // corner cobweb: spokes from the top-left corner joined by sagging threads
    const web = canvasTexture(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s)
      ctx.strokeStyle = 'rgba(230,230,235,0.75)'
      ctx.lineWidth = 1.2
      const spokes = 7
      const angle = (i: number) => (i / (spokes - 1)) * (Math.PI / 2)
      for (let i = 0; i < spokes; i++) {
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(Math.cos(angle(i)) * s, Math.sin(angle(i)) * s)
        ctx.stroke()
      }
      for (let r = 24; r < s; r += 26) {
        ctx.beginPath()
        ctx.moveTo(r, 0)
        for (let i = 0; i < spokes - 1; i++) {
          const am = (angle(i) + angle(i + 1)) / 2
          ctx.quadraticCurveTo(Math.cos(am) * r * 0.86, Math.sin(am) * r * 0.86, Math.cos(angle(i + 1)) * r, Math.sin(angle(i + 1)) * r)
        }
        ctx.stroke()
      }
    })
    // the night outside the window: moon, a cloud and a bare branch
    const view = canvasTexture(256, (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s)
      g.addColorStop(0, '#0c1430')
      g.addColorStop(1, '#3a4a78')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, s, s)
      ctx.fillStyle = '#f3f0d8'
      ctx.shadowColor = '#f3f0d8'
      ctx.shadowBlur = 30
      ctx.beginPath()
      ctx.arc(s * 0.62, s * 0.32, s * 0.13, 0, Math.PI * 2)
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.fillStyle = 'rgba(20,24,40,0.7)'
      ctx.fillRect(s * 0.3, s * 0.36, s * 0.6, s * 0.05)
      ctx.strokeStyle = '#05060c'
      ctx.lineCap = 'round'
      const branch = (x: number, y: number, a: number, len: number, w: number): void => {
        if (w < 1) return
        const x2 = x + Math.cos(a) * len
        const y2 = y + Math.sin(a) * len
        ctx.lineWidth = w
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x2, y2)
        ctx.stroke()
        branch(x2, y2, a - 0.45, len * 0.7, w * 0.65)
        branch(x2, y2, a + 0.35, len * 0.65, w * 0.6)
      }
      branch(0, s * 0.9, -0.6, s * 0.3, 9)
    })
    // dark portrait of a silhouette whose eyes glow red
    const portrait = canvasTexture(256, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s * 0.4, 10, s / 2, s / 2, s * 0.7)
      g.addColorStop(0, '#4a3a2a')
      g.addColorStop(1, '#120c08')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, s, s)
      ctx.fillStyle = '#080504'
      ctx.beginPath()
      ctx.ellipse(s / 2, s * 0.38, s * 0.15, s * 0.19, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.ellipse(s / 2, s * 0.95, s * 0.36, s * 0.38, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ff3b2a'
      ctx.shadowColor = '#ff3b2a'
      ctx.shadowBlur = 10
      for (const x of [-0.055, 0.055]) {
        ctx.beginPath()
        ctx.arc(s * (0.5 + x), s * 0.36, 4, 0, Math.PI * 2)
        ctx.fill()
      }
    })
    const fade = canvasTexture(64, (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(1, '#000000')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, s, s)
    })
    hauntedMats = {
      floor: new MeshStandardMaterial({ map: floor, roughness: 0.85 }),
      wall: new MeshStandardMaterial({ map: hauntedWall(), roughness: 0.95 }),
      wood: new MeshStandardMaterial({ color: '#3b2a1e', roughness: 0.85 }),
      sheet: new MeshStandardMaterial({ color: '#c9c2b4', roughness: 0.95 }),
      wax: new MeshStandardMaterial({ color: '#efe4c8', roughness: 0.6 }),
      web: new MeshBasicMaterial({ map: web, transparent: true, depthWrite: false, side: DoubleSide }),
      view: new MeshBasicMaterial({ map: view, toneMapped: false, fog: false }),
      portrait: new MeshBasicMaterial({ map: portrait }),
      shaft: new MeshBasicMaterial({ color: '#9fb6e8', alphaMap: fade, transparent: true, opacity: 0.12, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }),
      ghost: new MeshBasicMaterial({ color: '#dfe8ff', transparent: true, opacity: 0.32, depthWrite: false, fog: false }),
    }
  }
  return hauntedMats
}

/** Window frame pieces: x, y, width, height. */
const WINDOW_FRAME: ReadonlyArray<[number, number, number, number]> = [
  [0, 3.1, 5.6, 0.3],
  [0, -3.1, 5.6, 0.3],
  [-2.65, 0, 0.3, 6.4],
  [2.65, 0, 0.3, 6.4],
  [0, 0, 0.15, 6],
  [0, 0.6, 5, 0.15],
]

/** Boarded-up window on the back wall with moonlight slanting in. */
function BoardedWindow() {
  const m = hauntedMaterials()
  const x = 7
  return (
    <group>
      <group position={[x, FLOOR_Y + 9.5, BACK_Z + 0.05]}>
        <mesh material={m.view} raycast={noRaycast}>
          <planeGeometry args={[5, 6]} />
        </mesh>
        {WINDOW_FRAME.map(([bx, by, w, h]) => (
          <mesh key={`${bx}|${by}|${w}`} position={[bx, by, 0.15]} material={m.wood} raycast={noRaycast}>
            <boxGeometry args={[w, h, 0.3]} />
          </mesh>
        ))}
        {/* planks nailed across */}
        <mesh position={[0, 1.2, 0.4]} rotation={[0, 0, 0.55]} material={m.wood} castShadow raycast={noRaycast}>
          <boxGeometry args={[6.6, 0.6, 0.18]} />
        </mesh>
        <mesh position={[0, -1.4, 0.4]} rotation={[0, 0, -0.7]} material={m.wood} castShadow raycast={noRaycast}>
          <boxGeometry args={[6.6, 0.6, 0.18]} />
        </mesh>
      </group>
      {/* light shaft falling from the window into the room */}
      <mesh position={[x - 1, FLOOR_Y + 6, BACK_Z + 6]} rotation={[-0.78, 0, 0]} material={m.shaft} renderOrder={3} raycast={noRaycast}>
        <planeGeometry args={[5, 15]} />
      </mesh>
    </group>
  )
}

/** Candle on a crate; its flame and light flicker. */
function Candle({ x, z, seed, reducedMotion }: { x: number; z: number; seed: number; reducedMotion: boolean }) {
  const m = hauntedMaterials()
  const light = useRef<PointLight>(null)
  const flame = useRef<Sprite>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed
    const k = reducedMotion ? 1 : 0.8 + Math.sin(t * 9) * 0.08 + Math.sin(t * 23) * 0.06 + Math.sin(t * 3.1) * 0.06
    if (light.current) light.current.intensity = 14 * k
    flame.current?.scale.set(1.3 * k, 1.8 * k, 1)
  })
  return (
    <group position={[x, FLOOR_Y, z]}>
      <mesh position={[0, 0.9, 0]} material={m.wood} castShadow receiveShadow raycast={noRaycast}>
        <boxGeometry args={[1.8, 1.8, 1.8]} />
      </mesh>
      <mesh position={[0, 2.35, 0]} material={m.wax} raycast={noRaycast}>
        <cylinderGeometry args={[0.2, 0.22, 1.1, 12]} />
      </mesh>
      <group position={[0, 3.05, 0]}>
        <Glow color="#ffb347" size={1.4} spriteRef={flame} />
        <pointLight ref={light} color="#ff9a3a" intensity={14} distance={16} decay={2} />
      </group>
    </group>
  )
}

/** A faint sheet ghost drifting back and forth behind the table. */
function Ghost({ reducedMotion }: { reducedMotion: boolean }) {
  const m = hauntedMaterials()
  const ref = useRef<Group>(null)
  useFrame(({ clock }) => {
    const g = ref.current
    if (!g) return
    const t = reducedMotion ? 0 : clock.elapsedTime
    g.position.set(Math.sin(t * 0.18) * 17, FLOOR_Y + 7 + Math.sin(t * 1.3) * 0.5, -14 + Math.cos(t * 0.18) * 2.5)
    g.rotation.y = Math.cos(t * 0.18) * 0.6
  })
  return (
    <group ref={ref}>
      <mesh position={[0, 1.4, 0]} material={m.ghost} raycast={noRaycast}>
        <sphereGeometry args={[1, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh material={m.ghost} raycast={noRaycast}>
        <cylinderGeometry args={[1, 1.4, 2.8, 20, 1, true]} />
      </mesh>
      {[-0.35, 0.35].map((ex) => (
        <mesh key={ex} position={[ex, 1.6, 0.85]} raycast={noRaycast}>
          <sphereGeometry args={[0.15, 8, 6]} />
          <meshBasicMaterial color="#0a0a14" transparent opacity={0.8} />
        </mesh>
      ))}
    </group>
  )
}

/** Cobwebs in the upper corners of the room. */
function Cobwebs() {
  const m = hauntedMaterials()
  const top = FLOOR_Y + WALL_H - 3
  return (
    <group>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * (SIDE_X - 3), top, BACK_Z + 0.08]} scale={[-side, 1, 1]} material={m.web} raycast={noRaycast}>
            <planeGeometry args={[6, 6]} />
          </mesh>
          <mesh position={[side * (SIDE_X - 1.6), top + 0.6, BACK_Z + 1.6]} rotation={[0, side * Math.PI * 0.25, 0]} scale={[-side, 1, 1]} material={m.web} raycast={noRaycast}>
            <planeGeometry args={[4.5, 4.5]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** An abandoned house: rotten floor, peeling wallpaper, a boarded window, candles and a ghost. */
export function HauntedHouse({ reducedMotion }: { reducedMotion: boolean }) {
  const m = hauntedMaterials()
  return (
    <group>
      <Shell floor={m.floor} wall={m.wall} />
      <Desk top={m.wood} leg={m.wood} />
      <BoardedWindow />
      <Cobwebs />
      <Candle x={-11.5} z={-5} seed={0} reducedMotion={reducedMotion} />
      <Candle x={11.5} z={2} seed={2.3} reducedMotion={reducedMotion} />
      {/* crooked portrait */}
      <group position={[-11, FLOOR_Y + 10, BACK_Z + 0.2]} rotation={[0, 0, 0.12]}>
        <mesh raycast={noRaycast}>
          <boxGeometry args={[4.2, 5.2, 0.25]} />
          <meshStandardMaterial color="#6b5023" roughness={0.5} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0, 0.14]} material={m.portrait} raycast={noRaycast}>
          <planeGeometry args={[3.5, 4.5]} />
        </mesh>
      </group>
      {/* armchair under a dust sheet */}
      <group position={[18, FLOOR_Y, -13]} rotation={[0, -0.5, 0]}>
        <mesh position={[0, 1.6, 0]} scale={[2.6, 1.9, 2.2]} material={m.sheet} castShadow raycast={noRaycast}>
          <sphereGeometry args={[1, 20, 14]} />
        </mesh>
        <mesh position={[0, 3.6, -1.2]} scale={[2.3, 1.6, 0.9]} material={m.sheet} castShadow raycast={noRaycast}>
          <sphereGeometry args={[1, 20, 14]} />
        </mesh>
      </group>
      <Ghost reducedMotion={reducedMotion} />
    </group>
  )
}
