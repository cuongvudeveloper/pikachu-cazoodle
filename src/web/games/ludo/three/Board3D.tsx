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
//   settings       LudoSettings (unused for drawing, kept so both boards share a signature)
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
import { Component, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import { BoxGeometry, CanvasTexture, CylinderGeometry, Euler, MeshStandardMaterial, PCFSoftShadowMap, Quaternion, SRGBColorSpace, SpriteMaterial, Vector3, type Group, type Mesh } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { LudoSettings, LudoState } from '../../../../shared/games/ludo/types'
import { GRID, positionCell, positionPoint, spotKey, stableBlock, type Cell, type Point } from '../geometry'
import { seatScore, textOn, type SeatInfo } from '../seats'
import { WALK_STEP_MS, horseKey, useTokenWalk } from '../useTokenWalk'
import { CharacterFigure } from './Figures'
import { Bx, mat } from './parts'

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
const TOP = 0.3 // height of the board surface
const PARCHMENT = '#f3ead6'
const BRASS = '#d9a93a'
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
    m = new SpriteMaterial({ map: tex, transparent: true, depthTest: false })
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
    m = new SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    plateMaterials.set(key, m)
  }
  return m
}

const noRaycast = () => null

// --- static scenery --------------------------------------------------------------------------

function Table() {
  return (
    <group>
      <Bx s={[GRID + 0.9, TOP, GRID + 0.9]} p={[0, TOP / 2 - 0.02, 0]} c={BRASS} rough={0.35} metal={0.6} />
      <Bx s={[GRID + 0.3, 0.04, GRID + 0.3]} p={[0, TOP - 0.01, 0]} c={PARCHMENT} rough={0.9} shadow={false} />
      <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[40, 48]} />
        <meshStandardMaterial color="#2a0b10" roughness={1} />
      </mesh>
    </group>
  )
}

function Stables({ infos, viewSeat, turnSeat }: { infos: SeatInfo[]; viewSeat: number; turnSeat: number | null }) {
  return (
    <>
      {[0, 1, 2, 3].map((seat) => {
        const info = infos.find((i) => i.seat.seat === seat)
        const color = info?.color ?? UNUSED
        const block = stableBlock(seat, viewSeat)
        const cx = block.col + block.size / 2 - HALF
        const cz = block.row + block.size / 2 - HALF
        const active = turnSeat === seat
        return (
          <group key={seat} position={[cx, TOP + 0.02, cz]}>
            <mesh>
              <boxGeometry args={[block.size - 0.4, 0.05, block.size - 0.4]} />
              <meshStandardMaterial color={color} transparent opacity={info ? (active ? 0.6 : 0.35) : 0.14} roughness={0.8} emissive={active ? color : '#000000'} emissiveIntensity={active ? 0.35 : 0} />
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
                material={plateMaterial(
                  info.badge,
                  `${info.name.length > 14 ? `${info.name.slice(0, 13)}…` : info.name} · ${seatScore(info.seat).home} điểm`,
                  color,
                  active,
                )}
                renderOrder={9}
                raycast={noRaycast}
              />
            )}
            {[0, 1, 2, 3].map((h) => {
              const [sx, sz] = toWorld(positionPoint(seat, -1, h, viewSeat))
              return (
                <mesh key={h} position={[sx - cx, 0.03, sz - cz]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.38, 0.55, 28]} />
                  <meshStandardMaterial color="#fffaf0" transparent opacity={0.8} />
                </mesh>
              )
            })}
          </group>
        )
      })}
    </>
  )
}

function Cells({ infos, viewSeat }: { infos: SeatInfo[]; viewSeat: number }) {
  const cells = useMemo(() => deriveCells(viewSeat), [viewSeat])
  const colorOf = (seat: number) => infos.find((i) => i.seat.seat === seat)?.color ?? UNUSED
  return (
    <>
      {cells.map((c) => {
        const x = c.col + 0.5 - HALF
        const z = c.row + 0.5 - HALF
        const shared = c.seats.length > 1
        const tint = c.entryOf !== null ? colorOf(c.entryOf) : shared ? BRASS : colorOf(c.seats[0])
        if (!shared) {
          return (
            <group key={c.key} position={[x, TOP + 0.04, z]}>
              <Bx s={[0.86, 0.07, 0.86]} c={tint} rough={0.6} />
            </group>
          )
        }
        return (
          <group key={c.key} position={[x, TOP + 0.03, z]}>
            <mesh geometry={CELL_GEO} material={mat(tint, 0.6)} receiveShadow />
            <mesh geometry={CELL_TOP_GEO} material={mat(c.entryOf !== null ? tint : '#fffaf0', 0.7)} receiveShadow />
          </group>
        )
      })}
    </>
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
            <meshBasicMaterial color={capturing ? '#ff4d6d' : '#ffd166'} transparent opacity={hover ? 1 : 0.85} />
          </mesh>
        </group>
      )}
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
          <meshBasicMaterial color={color} transparent opacity={0.4} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.44, 0.54, 28]} />
          <meshBasicMaterial color={color} />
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

let dieMaterialCache: MeshStandardMaterial[] | null = null
function dieMaterials(): MeshStandardMaterial[] {
  if (!dieMaterialCache) {
    dieMaterialCache = FACE_VALUES.map((n) => {
      const c = document.createElement('canvas')
      c.width = c.height = 128
      const ctx = c.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#fffdf6'
        ctx.fillRect(0, 0, 128, 128)
        ctx.fillStyle = n === 1 ? '#c81e3a' : '#2b2418'
        for (const i of PIP_LAYOUT[n]) {
          ctx.beginPath()
          ctx.arc(28 + (i % 3) * 36, 28 + Math.floor(i / 3) * 36, n === 1 ? 17 : 12, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      const tex = new CanvasTexture(c)
      tex.colorSpace = SRGBColorSpace
      return new MeshStandardMaterial({ map: tex, roughness: 0.4 })
    })
  }
  return dieMaterialCache
}

const DIE = 0.6
const DIE_GEO = new BoxGeometry(DIE, DIE, DIE)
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

// --- scene -----------------------------------------------------------------------------------

function Scene({ state, infos, viewSeat, legalMoves, busy, reducedMotion, diceCount, spins, held = null, onMove }: Board3DProps) {
  const walk = useTokenWalk(state, reducedMotion)
  const shown = useMemo(() => (held ? { ...walk.shown, ...held } : walk.shown), [walk.shown, held])
  const turnInfo = infos[state.turn]
  const interactive = legalMoves.length > 0 && !busy
  const movableHorses = useMemo(() => new Set(legalMoves.map((m) => m.horse)), [legalMoves])
  const captureHorses = useMemo(() => new Set(legalMoves.filter((m) => m.capture).map((m) => m.horse)), [legalMoves])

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
      <hemisphereLight args={['#fff4e0', '#4a2a1a', 0.85]} />
      <directionalLight
        position={[6, 14, 9]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={11}
        shadow-camera-bottom={-11}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-bias={-0.0005}
      />
      <Table />
      <Stables infos={infos} viewSeat={viewSeat} turnSeat={state.phase === 'over' ? null : (turnInfo?.seat.seat ?? null)} />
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
          <p>Không dựng được bàn cờ 3D trên thiết bị này. Hãy chuyển sang chế độ 2D.</p>
        </div>
      )
    }
    return this.props.children
  }
}

export default function Board3D(props: Board3DProps) {
  const { legalMoves, busy, onMove, infos, state } = props
  const turnName = infos[state.turn]?.name ?? ''
  return (
    <div className="relative h-full w-full" role="group" aria-label="Bàn cờ cá ngựa 3D">
      <GlBoundary>
        <Canvas
          shadows={{ type: PCFSoftShadowMap }}
          dpr={[1, 1.75]}
          camera={{ fov: 38, near: 0.1, far: 120, position: [0, 14, 11] }}
          gl={{ alpha: true, antialias: true, powerPreference: 'default' }}
          style={{ touchAction: 'none' }}
        >
          <Scene {...props} />
        </Canvas>
      </GlBoundary>
      {/* Keyboard / screen-reader access to the same moves the 3D markers offer. */}
      <div className="sr-only">
        {legalMoves.map((m) => (
          <button key={m.key} type="button" disabled={busy} onClick={() => onMove(m.key)}>
            {`${turnName}: đi quân ${m.horse + 1} (${m.label})`}
          </button>
        ))}
      </div>
    </div>
  )
}
