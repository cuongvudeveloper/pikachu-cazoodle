// 3D tabletop version of the Ludo board (three.js via react-three-fiber). Lazily loaded: import
// it only through `LazyBoard3D` in ./index.ts so three.js stays out of the main bundle.
//
// The board is geometry-agnostic: every cell and horse position comes from ../geometry
// (positionCell / positionPoint / stableBlock), so a layout change there is picked up here.
// World mapping: one grid cell = one world unit, x = gridX - GRID/2, z = gridY - GRID/2, so the
// viewer's side of the board (bottom of the 2D board) is nearest to the camera.
//
// Props (same data as the 2D `Board`, but moves are generic so two dice / reverse moves work):
//   state          LudoState (public game state)
//   settings       LudoSettings (only `scene` is used for drawing: the backdrop theme)
//   infos          SeatInfo[] (seat colours, names, member.choice = character id)
//   viewSeat       seat whose point of view is shown (its stable is nearest the viewer)
//   legalMoves     moves the viewer can play now: { key, horse, targetCell, label, capture };
//                  empty when it is not the viewer's turn
//   busy           true while an action is being sent (disables clicks)
//   reducedMotion  snap instead of hopping/bobbing
//   diceCount      dice of the room's setting (1 or 2), drawn even before the first roll
//   spins          number of rolls seen; each increment throws the dice onto the table
//   onMove(key)    called with the chosen move's key; clicking a horse plays its first move,
//                  clicking a target marker plays that exact move
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Component, memo, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import { ACESFilmicToneMapping, AdditiveBlending, CanvasTexture, CylinderGeometry, Euler, MeshBasicMaterial, MeshPhysicalMaterial, PCFShadowMap, Quaternion, SRGBColorSpace, SpriteMaterial, Vector3, type Group, type Mesh } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { LudoSettings, LudoState } from '../../../../shared/games/ludo/types'
import { GRID, positionCell, positionPoint, spotKey, stableBlock, type Cell, type Point } from '../geometry'
import { seatScore, textOn, type SeatInfo } from '../seats'
import { WALK_STEP_MS, horseKey, useTokenWalk } from '../useTokenWalk'
import { Baked } from './bake'
import { CharacterFigure } from './Figures'
import { glossMat, isLowPower, mix } from './parts'
import { sceneTheme } from '../scenes'
import { Backdrop } from './Backdrops'
import { Atmosphere, BRASS, Dust, Lights, TOP, Table, glowTexture } from './Scenery'

export interface LegalMove3D {
  key: string
  horse: number
  targetCell: Cell | null
  label: string
  capture: boolean
}

export interface Board3DProps {
  state: LudoState
  settings: LudoSettings
  infos: SeatInfo[]
  viewSeat: number
  legalMoves: LegalMove3D[]
  busy: boolean
  reducedMotion: boolean
  diceCount: number
  spins: number
  /** Victims keep these squares until the capturing horse has arrived (see useKickSequence). */
  held?: Record<string, number> | null
  onMove: (key: string) => void
}

const HALF = GRID / 2
const UNUSED = '#8a7a66'
const STACK_OFFSETS: Record<number, Point[]> = {
  1: [{ x: 0, y: 0 }],
  2: [{ x: -0.2, y: 0 }, { x: 0.2, y: 0 }],
  3: [{ x: -0.2, y: 0.14 }, { x: 0.2, y: 0.14 }, { x: 0, y: -0.2 }],
  4: [{ x: -0.2, y: -0.2 }, { x: 0.2, y: -0.2 }, { x: -0.2, y: 0.2 }, { x: 0.2, y: 0.2 }],
}
const STACK_SCALE: Record<number, number> = { 1: 1, 2: 0.78, 3: 0.66, 4: 0.62 }
const MAX_POS_PROBE = 120

const CELL_GEO = new CylinderGeometry(0.43, 0.43, 0.06, 28)
const CELL_TOP_GEO = new CylinderGeometry(0.32, 0.32, 0.07, 28)

// --- board layout derived from geometry.ts ---------------------------------------------------

interface BoardCell {
  key: string
  col: number
  row: number
  /** Seats whose route passes this cell. One seat = private (home column), several = shared. */
  seats: number[]
  /** Seat whose first route cell this is (entry square). */
  entryOf: number | null
}

/** Probe every seat's route through geometry.ts and collect the distinct cells. */
function deriveCells(viewSeat: number): BoardCell[] {
  const cells = new Map<string, BoardCell>()
  for (let seat = 0; seat < 4; seat++) {
    for (let pos = 0; pos < MAX_POS_PROBE; pos++) {
      let cell: Cell | null
      try {
        cell = positionCell(seat, pos, viewSeat)
      } catch {
        cell = null
      }
      if (!cell) continue
      const key = `${cell.col},${cell.row}`
      let entry = cells.get(key)
      if (!entry) {
        entry = { key, col: cell.col, row: cell.row, seats: [], entryOf: null }
        cells.set(key, entry)
      }
      if (!entry.seats.includes(seat)) entry.seats.push(seat)
      if (pos === 0) entry.entryOf = seat
    }
  }
  return [...cells.values()]
}

const toWorld = (p: Point): [number, number] => [p.x - HALF, p.y - HALF]

// --- text sprite (target labels) -------------------------------------------------------------

const spriteMaterials = new Map<string, SpriteMaterial>()
function labelMaterial(text: string, bg: string): SpriteMaterial {
  const key = `${text}|${bg}`
  let m = spriteMaterials.get(key)
  if (!m) {
    const canvas = document.createElement('canvas')
    canvas.width = 192
    canvas.height = 80
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = bg
      ctx.beginPath()
      ctx.roundRect(4, 4, 184, 72, 30)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 44px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text.length > 8 ? `${text.slice(0, 7)}…` : text, 96, 42)
    }
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    m = new SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false, toneMapped: false })
    spriteMaterials.set(key, m)
  }
  return m
}

// Name plate beside each stable, just off the board edge so pieces and dice never cover it: badge pill in the seat colour, then name and home score
// (same content as the 2D board's stable label). Cached per text + colour; scores change rarely.
const PLATE_W = 640
const PLATE_OUT = HALF + 1.2 // plate distance from the board centre along z (table edge is HALF + 0.45)
const PLATE_H = 120
// The seat's chosen character stands on the floor right under its plate; the plate floats above its head.
const FLOOR_Y = -0.05
const PLATE_FIGURE_SCALE = 1.3
const PLATE_Y = 1.35 // plate height above the stable surface, clear of the figure's head
const plateMaterials = new Map<string, SpriteMaterial>()
function plateMaterial(badge: string, text: string, color: string, active: boolean): SpriteMaterial {
  const key = `${badge}|${text}|${color}|${active}`
  let m = plateMaterials.get(key)
  if (!m) {
    const canvas = document.createElement('canvas')
    canvas.width = PLATE_W
    canvas.height = PLATE_H
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.font = 'bold 50px system-ui, sans-serif'
      ctx.textBaseline = 'middle'
      const badgeW = ctx.measureText(badge).width + 40
      const textW = Math.min(ctx.measureText(text).width, PLATE_W - badgeW - 70)
      const w = badgeW + textW + 50
      const x0 = (PLATE_W - w) / 2
      ctx.fillStyle = 'rgba(255, 250, 240, 0.94)'
      ctx.strokeStyle = color
      ctx.lineWidth = active ? 10 : 5
      ctx.beginPath()
      ctx.roundRect(x0, 8, w, PLATE_H - 16, 52)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.roundRect(x0 + 10, 18, badgeW, PLATE_H - 36, 42)
      ctx.fill()
      ctx.fillStyle = textOn(color)
      ctx.textAlign = 'center'
      ctx.fillText(badge, x0 + 10 + badgeW / 2, PLATE_H / 2 + 2)
      ctx.fillStyle = '#2b2418'
      ctx.textAlign = 'left'
      ctx.fillText(text, x0 + badgeW + 26, PLATE_H / 2 + 2, textW)
    }
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    m = new SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false, toneMapped: false })
    plateMaterials.set(key, m)
  }
  return m
}

const noRaycast = () => null

// --- static scenery --------------------------------------------------------------------------

const HOLE_GEO = new CylinderGeometry(0.5, 0.5, 0.02, 28)
const HOLE_MAT = new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false })
const HOLE_RING_GEO = new CylinderGeometry(0.56, 0.56, 0.03, 28, 1, true)

/** One stable: lacquered rim, paper-tinted field with recessed horse slots; pulses while it is the seat's turn. */
function Stable({ seat, info, viewSeat, active, reducedMotion }: { seat: number; info: SeatInfo | undefined; viewSeat: number; active: boolean; reducedMotion: boolean }) {
  const color = info?.color ?? UNUSED
  const block = stableBlock(seat, viewSeat)
  const cx = block.col + block.size / 2 - HALF
  const cz = block.row + block.size / 2 - HALF
  const seated = info !== undefined
  const field = useMemo(() => new MeshPhysicalMaterial({ color: mix(color, '#f3ead6', seated ? 0.55 : 0.8), roughness: 0.5, clearcoat: isLowPower() ? 0 : 0.35, clearcoatRoughness: 0.4, emissive: color, emissiveIntensity: 0 }), [color, seated])
  useEffect(() => () => field.dispose(), [field])
  useFrame(({ clock }) => {
    field.emissiveIntensity = active ? (reducedMotion ? 0.3 : 0.28 + Math.sin(clock.elapsedTime * 3) * 0.16) : 0
  })
  const inner = block.size - 1.0
  return (
    <group position={[cx, TOP + 0.02, cz]}>
      <mesh material={glossMat(mix(color, '#241008', seated ? 0.25 : 0.5), 0.35, 0.1, 0.8)} castShadow receiveShadow>
        <boxGeometry args={[block.size - 0.4, 0.07, block.size - 0.4]} />
      </mesh>
      <mesh material={field} position={[0, 0.045, 0]} receiveShadow>
        <boxGeometry args={[inner, 0.04, inner]} />
      </mesh>
      {info && (
        <group position={[0, FLOOR_Y - (TOP + 0.02), Math.sign(cz) * PLATE_OUT - cz]}>
          <CharacterFigure id={info.member?.choice} color={color} scale={PLATE_FIGURE_SCALE} />
        </group>
      )}
      {info && (
        <sprite
          position={[0, PLATE_Y, Math.sign(cz) * PLATE_OUT - cz]}
          scale={[3.6, 0.675, 1]}
          material={plateMaterial(info.badge, `${info.name.length > 14 ? `${info.name.slice(0, 13)}…` : info.name} · ${seatScore(info.seat).home} điểm`, color, active)}
          renderOrder={9}
          raycast={noRaycast}
        />
      )}
      {/* Static: the 8 slot meshes merge into 2 draw calls. */}
      <Baked cacheKey={`holes|${seat}|${viewSeat}`}>
        {[0, 1, 2, 3].map((h) => {
          const [sx, sz] = toWorld(positionPoint(seat, -1, h, viewSeat))
          return (
            <group key={h} position={[sx - cx, 0.068, sz - cz]}>
              <mesh geometry={HOLE_GEO} material={HOLE_MAT} />
              <mesh geometry={HOLE_RING_GEO} material={glossMat(BRASS, 0.3, 0.8, 0.4)} />
            </group>
          )
        })}
      </Baked>
    </group>
  )
}

function Stables({ infos, viewSeat, turnSeat, reducedMotion }: { infos: SeatInfo[]; viewSeat: number; turnSeat: number | null; reducedMotion: boolean }) {
  return (
    <>
      {[0, 1, 2, 3].map((seat) => (
        <Stable key={seat} seat={seat} info={infos.find((i) => i.seat.seat === seat)} viewSeat={viewSeat} active={turnSeat === seat} reducedMotion={reducedMotion} />
      ))}
    </>
  )
}

const SQUARE_GEO = new RoundedBoxGeometry(0.88, 0.07, 0.88, 2, 0.025)
const SQUARE_TOP_GEO = new RoundedBoxGeometry(0.72, 0.05, 0.72, 2, 0.02)

function Cells({ infos, viewSeat }: { infos: SeatInfo[]; viewSeat: number }) {
  const cells = useMemo(() => deriveCells(viewSeat), [viewSeat])
  const colorOf = (seat: number) => infos.find((i) => i.seat.seat === seat)?.color ?? UNUSED
  // The track is static per view and seat colours: ~150 cell meshes (plus their shadow pass) merge
  // into one mesh per material.
  const colors = [0, 1, 2, 3].map(colorOf).join(',')
  return (
    <Baked cacheKey={`cells|${viewSeat}|${colors}`} receiveShadow>
      {cells.map((c) => {
        const x = c.col + 0.5 - HALF
        const z = c.row + 0.5 - HALF
        const shared = c.seats.length > 1
        const tint = c.entryOf !== null ? colorOf(c.entryOf) : shared ? BRASS : colorOf(c.seats[0])
        if (!shared) {
          // Private home-column square: tinted tile with a lighter raised face.
          return (
            <group key={c.key} position={[x, TOP + 0.04, z]}>
              <mesh geometry={SQUARE_GEO} material={glossMat(mix(tint, '#1a0c06', 0.3), 0.4, 0, 0.6)} castShadow receiveShadow />
              <mesh geometry={SQUARE_TOP_GEO} material={glossMat(tint, 0.35, 0, 0.8)} position={[0, 0.045, 0]} receiveShadow />
            </group>
          )
        }
        return (
          <group key={c.key} position={[x, TOP + 0.03, z]}>
            <mesh geometry={CELL_GEO} material={glossMat(mix(tint, '#1a0c06', 0.2), 0.35, 0.1, 0.7)} castShadow receiveShadow />
            <mesh geometry={CELL_TOP_GEO} material={glossMat(c.entryOf !== null ? tint : '#fffaf0', 0.4, 0, 0.8)} receiveShadow />
          </group>
        )
      })}
    </Baked>
  )
}

// --- pieces ----------------------------------------------------------------------------------

interface PieceModel {
  key: string
  seatNo: number
  horse: number
  idx: number
  characterId: string | undefined
  color: string
  x: number
  z: number
  scale: number
  eliminated: boolean
}

interface PieceProps {
  piece: PieceModel
  movable: boolean
  capturing: boolean
  reducedMotion: boolean
  onClick: () => void
}

function Piece({ piece, movable, capturing, reducedMotion, onClick }: PieceProps) {
  const group = useRef<Group>(null)
  const inner = useRef<Group>(null)
  const halo = useRef<Group>(null)
  const anim = useRef({ from: new Vector3(piece.x, 0, piece.z), to: new Vector3(piece.x, 0, piece.z), t: 1, dur: 0.15, arc: 0.22, spin: false })
  const [hover, setHover] = useState(false)

  useEffect(() => {
    const a = anim.current
    const g = group.current
    const here = g ? new Vector3(g.position.x, 0, g.position.z) : new Vector3(piece.x, 0, piece.z)
    const next = new Vector3(piece.x, 0, piece.z)
    if (reducedMotion || here.distanceTo(next) < 1e-3) {
      a.from.copy(next)
      a.to.copy(next)
      a.t = 1
      if (g) g.position.set(next.x, 0, next.z)
      return
    }
    const dist = here.distanceTo(next)
    a.from.copy(here)
    a.to.copy(next)
    a.t = 0
    a.spin = dist > 2.6 // stable entry or capture knock-back: a longer, spinning flight
    a.dur = a.spin ? 0.55 : Math.min(WALK_STEP_MS / 1000, 0.15)
    a.arc = a.spin ? 1.1 : 0.22
  }, [piece.x, piece.z, reducedMotion])

  useFrame(({ clock }, dt) => {
    const a = anim.current
    const g = group.current
    if (!g) return
    let lift = 0
    if (a.t < 1) {
      a.t = Math.min(1, a.t + dt / a.dur)
      const e = a.t * a.t * (3 - 2 * a.t)
      g.position.set(a.from.x + (a.to.x - a.from.x) * e, 0, a.from.z + (a.to.z - a.from.z) * e)
      lift = Math.sin(Math.PI * a.t) * a.arc
      if (inner.current) inner.current.rotation.y = a.spin ? a.t * Math.PI * 2 : 0
    } else if (inner.current) {
      inner.current.rotation.y = 0
    }
    const bob = movable && !reducedMotion ? 0.07 + Math.sin(clock.elapsedTime * 5) * 0.06 : 0
    if (inner.current) inner.current.position.y = lift + bob
    if (halo.current) {
      const s = 1 + (reducedMotion ? 0 : Math.sin(clock.elapsedTime * 5) * 0.08)
      halo.current.scale.set(s, 1, s)
    }
  })

  return (
    <group
      ref={group}
      position={[piece.x, 0, piece.z]}
      onClick={
        movable
          ? (e) => {
              e.stopPropagation()
              onClick()
            }
          : undefined
      }
      onPointerOver={
        movable
          ? (e) => {
              e.stopPropagation()
              setHover(true)
              document.body.style.cursor = 'pointer'
            }
          : undefined
      }
      onPointerOut={
        movable
          ? () => {
              setHover(false)
              document.body.style.cursor = ''
            }
          : undefined
      }
    >
      {movable && (
        <group ref={halo} position={[0, TOP + 0.08, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.36 * piece.scale + 0.1, 0.48 * piece.scale + 0.12, 32]} />
            <meshBasicMaterial color={capturing ? '#ff4d6d' : '#ffd166'} transparent opacity={hover ? 1 : 0.85} toneMapped={false} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} scale={1.9 * piece.scale + 0.4} raycast={noRaycast} renderOrder={2}>
            <circleGeometry args={[0.5, 24]} />
            <meshBasicMaterial map={glowTexture()} color={capturing ? '#ff4d6d' : '#ffd166'} transparent opacity={0.75} depthWrite={false} blending={AdditiveBlending} fog={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
          </mesh>
        </group>
      )}
      {/* seat-coloured footprint on the board, so every piece shows whose it is from any angle */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, TOP + 0.012, 0]} raycast={noRaycast} renderOrder={1}>
        <circleGeometry args={[0.46 * piece.scale + 0.06, 28]} />
        <meshBasicMaterial color={piece.color} transparent opacity={0.6} depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </mesh>
      <group ref={inner} position={[0, TOP, 0]}>
        <group scale={hover ? 1.08 : 1}>
          <CharacterFigure id={piece.characterId} color={piece.color} scale={piece.scale} />
        </group>
      </group>
    </group>
  )
}

function TargetMarker({ move, onMove }: { move: LegalMove3D; onMove: (key: string) => void }) {
  const ring = useRef<Group>(null)
  const cell = move.targetCell
  useFrame(({ clock }) => {
    if (ring.current) ring.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 5) * 0.07)
  })
  if (!cell) return null
  const color = move.capture ? '#ff4d6d' : '#ffd166'
  return (
    <group
      position={[cell.col + 0.5 - HALF, TOP + 0.09, cell.row + 0.5 - HALF]}
      onClick={(e) => {
        e.stopPropagation()
        onMove(move.key)
      }}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <group ref={ring}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.5, 28]} />
          <meshBasicMaterial color={color} transparent opacity={0.4} toneMapped={false} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]} scale={2.2} raycast={noRaycast} renderOrder={2}>
          <circleGeometry args={[0.5, 24]} />
          <meshBasicMaterial map={glowTexture()} color={color} transparent opacity={0.6} depthWrite={false} blending={AdditiveBlending} fog={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.44, 0.54, 28]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      </group>
      <sprite position={[0, 1.15, 0]} scale={[1.5, 0.62, 1]} material={labelMaterial(move.label, move.capture ? '#be123c' : '#7a5a14')} renderOrder={10} />
    </group>
  )
}

// --- dice ------------------------------------------------------------------------------------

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
const REST_Y = TOP + 0.07 + DIE / 2 // lying on the board, just above the raised squares

// A throw: the die drops from above, bounces a few times with less height each time and slides
// into its landing spot while its tumbling slows to a stop on the rolled face. The path is
// computed, not simulated, so it always ends exactly where it should, face up.
const GRAVITY = 34
const DROP = 3.1
const BOUNCES = [0.45, 0.12, 0.03]
const fallTime = (h: number) => Math.sqrt((2 * h) / GRAVITY)
const SEGMENTS = [{ kind: 'fall', h: DROP, dur: fallTime(DROP) }, ...BOUNCES.map((h) => ({ kind: 'bounce', h, dur: 2 * fallTime(h) }))]
const THROW_SECONDS = SEGMENTS.reduce((t, seg) => t + seg.dur, 0)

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

interface Die3DProps {
  value: number
  nonce: number
  land: [number, number]
  from: [number, number]
  used: boolean
  reducedMotion: boolean
}

function Die3D({ value, nonce, land, from, used, reducedMotion }: Die3DProps) {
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
    m.position.set(from[0] + (land[0] - from[0]) * glide, REST_Y + throwHeight(t), from[1] + (land[1] - from[1]) * glide)
    // Tumble around a random axis, unwinding to exactly the rolled face up.
    const [rx, ry, rz] = UP[value] ?? UP[1]
    _up.setFromEuler(_euler.set(rx, ry, rz))
    _yaw.setFromAxisAngle(Y_AXIS, s.yaw)
    _final.multiplyQuaternions(_yaw, _up)
    _spin.setFromAxisAngle(s.axis, s.turns * (1 - k) ** 2.2)
    m.quaternion.multiplyQuaternions(_spin, _final)
  })

  return <mesh ref={mesh} geometry={DIE_GEO} material={materials} castShadow receiveShadow position={[land[0], REST_Y, land[1]]} />
}

interface TableDiceProps {
  state: LudoState
  infos: SeatInfo[]
  viewSeat: number
  diceCount: number
  spins: number
  reducedMotion: boolean
}

/**
 * The dice are thrown onto the roller's own stable, into its outer corner where no horse stands,
 * and stay there until the next roll.
 */
function TableDice({ state, infos, viewSeat, diceCount, spins, reducedMotion }: TableDiceProps) {
  const lastRoll = [...state.log].reverse().find((e) => e.type === 'roll')
  const roller = (lastRoll && infos.find((i) => i.seat.username === lastRoll.user)) ?? infos[state.turn] ?? infos[0]
  const block = stableBlock(roller?.seat.seat ?? viewSeat, viewSeat)
  const sx = block.col + block.size / 2 - HALF
  const sz = block.row + block.size / 2 - HALF
  const len = Math.hypot(sx, sz) || 1
  const out: [number, number] = [sx / len, sz / len] // board centre -> this stable's outer corner
  const side: [number, number] = [-out[1], out[0]]
  const showUsed = state.dice.length > 0 && state.phase !== 'roll'
  return (
    <>
      {Array.from({ length: diceCount }, (_, i) => {
        const spread = (i - (diceCount - 1) / 2) * 0.9
        const land: [number, number] = [sx + out[0] * 2.5 + side[0] * spread, sz + out[1] * 2.5 + side[1] * spread]
        const from: [number, number] = [land[0] - out[0] * 1.8 + side[0] * spread * 0.4, land[1] - out[1] * 1.8 + side[1] * spread * 0.4]
        return (
          <Die3D
            key={i}
            value={state.dice[i]?.value ?? 1}
            nonce={spins}
            land={land}
            from={from}
            used={showUsed && !!state.dice[i]?.used}
            reducedMotion={reducedMotion}
          />
        )
      })}
    </>
  )
}

// --- camera ----------------------------------------------------------------------------------

/** Orbit camera: limited zoom, tilt and swing so the viewer's side always stays at the bottom. */
function CameraRig({ reducedMotion }: { reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera)
  const dom = useThree((s) => s.gl.domElement)
  const size = useThree((s) => s.size)
  const controls = useRef<OrbitControls | null>(null)

  useEffect(() => {
    const c = new OrbitControls(camera, dom)
    c.enablePan = false
    c.enableDamping = !reducedMotion
    c.minDistance = 8
    c.maxDistance = 30
    c.minPolarAngle = 0.25
    c.maxPolarAngle = Math.PI / 2.25
    c.minAzimuthAngle = -0.8
    c.maxAzimuthAngle = 0.8
    c.target.set(0, 0, 0.4)
    controls.current = c
    return () => {
      c.dispose()
      controls.current = null
    }
  }, [camera, dom, reducedMotion])

  // Frame the whole board for the current canvas shape (portrait phones need to sit further back).
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    const fov = 38
    const tan = Math.tan((fov * Math.PI) / 360)
    const dist = Math.max(10, Math.max(8.7 / (tan * aspect), 9.4 / tan) * 1.08)
    const dir = new Vector3(0, 0.78, 0.62).normalize()
    camera.position.copy(dir.multiplyScalar(dist)).add(new Vector3(0, 0, 0.4))
    controls.current?.update()
  }, [camera, size.width, size.height])

  useFrame(() => controls.current?.update())
  return null
}

// --- adaptive resolution ---------------------------------------------------------------------

const DPR_STEP = 0.25

/**
 * Keeps the frame rate up on slow GPUs: drops the canvas pixel ratio a step when a second averages
 * under ~45 fps and climbs back after several smooth seconds. Fast devices never leave full sharpness.
 */
function AdaptiveDpr({ max }: { max: number }) {
  const setDpr = useThree((s) => s.setDpr)
  const acc = useRef({ time: 0, frames: 0, dpr: max, good: 0, needGood: 4 })
  useFrame((_, dt) => {
    const a = acc.current
    // A hidden tab or a long main-thread task is not GPU load: drop the sample.
    if (dt > 0.25) {
      a.time = 0
      a.frames = 0
      return
    }
    a.time += dt
    a.frames++
    if (a.time < 1) return
    const fps = a.frames / a.time
    a.time = 0
    a.frames = 0
    if (fps < 45 && a.dpr > 1) {
      a.dpr = Math.max(1, a.dpr - DPR_STEP)
      a.good = 0
      a.needGood = Math.min(30, a.needGood * 2) // back off so it does not oscillate
      setDpr(a.dpr)
    } else if (fps > 56 && a.dpr < max) {
      if (++a.good >= a.needGood) {
        a.dpr = Math.min(max, a.dpr + DPR_STEP)
        a.good = 0
        setDpr(a.dpr)
      }
    } else {
      a.good = 0
    }
  })
  return null
}

// --- scene -----------------------------------------------------------------------------------

function Scene({ state, settings, infos, viewSeat, legalMoves, busy, reducedMotion, diceCount, spins, held = null, onMove }: Board3DProps) {
  const theme = sceneTheme(settings.scene)
  const walk = useTokenWalk(state, reducedMotion)
  const shown = useMemo(() => (held ? { ...walk.shown, ...held } : walk.shown), [walk.shown, held])
  const turnInfo = infos[state.turn]
  const interactive = legalMoves.length > 0 && !busy
  const movableHorses = useMemo(() => new Set(legalMoves.map((m) => m.horse)), [legalMoves])
  const captureHorses = useMemo(() => new Set(legalMoves.filter((m) => m.capture).map((m) => m.horse)), [legalMoves])

  // Chosen once: three allocates the shadow map a single time.
  const [small] = useState(isLowPower)
  const shadowSize = small ? 1024 : 2048
  const [maxDpr] = useState(() => Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, small ? 1.5 : 2))
  const dustCount = small ? 28 : 56
  const turnSeatNo = state.phase === 'over' ? null : (turnInfo?.seat.seat ?? null)
  const seatColors = useMemo(() => [0, 1, 2, 3].map((n) => infos.find((i) => i.seat.seat === n)?.color ?? UNUSED), [infos])
  const activeSeat = useMemo(() => {
    if (turnSeatNo === null || !turnInfo) return null
    const block = stableBlock(turnSeatNo, viewSeat)
    return { x: block.col + block.size / 2 - HALF, z: block.row + block.size / 2 - HALF, color: turnInfo.color }
  }, [turnSeatNo, turnInfo, viewSeat])

  const pieces = useMemo(() => {
    const raw = infos.flatMap((info) =>
      info.seat.horses.map((_, horse) => {
        const pos = shown[horseKey(info.seat.seat, horse)] ?? info.seat.horses[horse]
        return { info, horse, pos, spot: spotKey(info.seat.seat, pos, horse, viewSeat) }
      }),
    )
    const groups = new Map<string, number>()
    for (const t of raw) groups.set(t.spot, (groups.get(t.spot) ?? 0) + 1)
    const seen = new Map<string, number>()
    return raw.map((t): PieceModel => {
      const n = Math.min(groups.get(t.spot) ?? 1, 4)
      const i = seen.get(t.spot) ?? 0
      seen.set(t.spot, i + 1)
      const base = positionPoint(t.info.seat.seat, t.pos, t.horse, viewSeat)
      const off = STACK_OFFSETS[n][Math.min(i, n - 1)]
      const [x, z] = toWorld({ x: base.x + off.x, y: base.y + off.y })
      return {
        key: horseKey(t.info.seat.seat, t.horse),
        seatNo: t.info.seat.seat,
        horse: t.horse,
        idx: t.info.idx,
        characterId: t.info.member?.choice ?? undefined,
        color: t.info.color,
        x,
        z,
        scale: STACK_SCALE[n],
        eliminated: t.info.seat.eliminated,
      }
    })
  }, [infos, shown, viewSeat])

  return (
    <>
      <Atmosphere theme={theme} />
      <Lights active={activeSeat} reducedMotion={reducedMotion} shadowSize={shadowSize} seatLight={!small} theme={theme} />
      <Dust count={dustCount} reducedMotion={reducedMotion} theme={theme} />
      <Backdrop theme={theme} reducedMotion={reducedMotion} lowPower={small} />
      <Table seatColors={seatColors} viewSeat={viewSeat} theme={theme} />
      <Stables infos={infos} viewSeat={viewSeat} turnSeat={turnSeatNo} reducedMotion={reducedMotion} />
      <Cells infos={infos} viewSeat={viewSeat} />
      {interactive && legalMoves.map((m) => <TargetMarker key={m.key} move={m} onMove={onMove} />)}
      {pieces.map((p) => {
        const movable = interactive && turnInfo?.seat.seat === p.seatNo && movableHorses.has(p.horse)
        return (
          <Piece
            key={p.key}
            piece={p}
            movable={movable}
            capturing={captureHorses.has(p.horse)}
            reducedMotion={reducedMotion}
            onClick={() => {
              const first = legalMoves.find((m) => m.horse === p.horse)
              if (first) onMove(first.key)
            }}
          />
        )
      })}
      <TableDice state={state} infos={infos} viewSeat={viewSeat} diceCount={diceCount} spins={spins} reducedMotion={reducedMotion} />
      <CameraRig reducedMotion={reducedMotion} />
      <AdaptiveDpr max={maxDpr} />
    </>
  )
}

// --- error boundary --------------------------------------------------------------------------

class GlBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('3D board failed', error, info.componentStack)
  }
  override render() {
    if (this.state.failed) {
      return (
        <div className="grid h-full w-full place-items-center p-6 text-center text-[#fbeee6]">
          <p>Thiết bị này không hiển thị được bàn cờ 3D. Bạn hãy chuyển sang chế độ 2D.</p>
        </div>
      )
    }
    return this.props.children
  }
}

// Memoised: the match re-renders every second for its clock, the 3D scene only when its props change.
export default memo(function Board3D(props: Board3DProps) {
  const { legalMoves, busy, onMove, infos, state } = props
  const turnName = infos[state.turn]?.name ?? ''
  return (
    <div className="relative h-full w-full" role="group" aria-label="Bàn cờ cá ngựa 3D">
      <GlBoundary>
        <Canvas
          shadows={{ type: PCFShadowMap }}
          dpr={isLowPower() ? [1, 1.5] : [1, 2]}
          camera={{ fov: 38, near: 0.1, far: 120, position: [0, 14, 11] }}
          gl={{ alpha: true, antialias: true, powerPreference: 'default' }}
          style={{ touchAction: 'none' }}
          onCreated={({ gl }) => {
            gl.toneMapping = ACESFilmicToneMapping
            gl.toneMappingExposure = 1.05
            gl.outputColorSpace = SRGBColorSpace
          }}
        >
          <Scene {...props} />
        </Canvas>
      </GlBoundary>
      {/* Keyboard / screen-reader access to the same moves the 3D markers offer. */}
      <div className="sr-only">
        {legalMoves.map((m) => (
          <button key={m.key} type="button" disabled={busy} onClick={() => onMove(m.key)}>
            {`${turnName}: đi ngựa ${m.horse + 1} (${m.label})`}
          </button>
        ))}
      </div>
    </div>
  )
})
