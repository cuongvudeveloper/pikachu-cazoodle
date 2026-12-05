// 3D Cờ tỷ phú table (three.js via react-three-fiber). Lazily loaded through `LazyBoard3D` in
// ./Match.tsx so three.js stays out of the main bundle.
//
// It reuses the Ludo table's look: the same sky, fog, lights and dust (../ludo/three/Scenery), the
// room's chosen backdrop (../ludo/three/Backdrops) and each player's character figure
// (../ludo/three/Figures) as the token. The board itself is a slab whose top is drawn into a canvas
// texture from the public state; clicking it selects the square under the pointer.
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Component, memo, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import { ACESFilmicToneMapping, CanvasTexture, PCFShadowMap, SRGBColorSpace, Vector3, type Group } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { BOARD, GROUP_COLORS, isBuyable } from '../../../shared/games/typhu/board'
import type { TyphuDeed, TyphuState } from '../../../shared/games/typhu/types'
import type { SceneTheme } from '../ludo/scenes'
import { Backdrop } from '../ludo/three/Backdrops'
import { CharacterFigure } from '../ludo/three/Figures'
import { isLowPower } from '../ludo/three/parts'
import { Atmosphere, Dust, Lights } from '../ludo/three/Scenery'
import { cellOf, money, sideOf, type PlayerInfo } from './model'

export interface Board3DProps {
  theme: SceneTheme
  state: TyphuState
  infos: PlayerInfo[]
  selected: number | null
  onSelect: (square: number) => void
  reducedMotion: boolean
}

const SIZE = 12
const CELL = SIZE / 11
const TOP = 0.32
const noRaycast = () => null

function cellCenter(square: number): { x: number; z: number } {
  const { row, col } = cellOf(square)
  return { x: (col + 0.5) * CELL - SIZE / 2, z: (row + 0.5) * CELL - SIZE / 2 }
}

// --- board texture ---------------------------------------------------------------------------

const TEX = 2048
const PX = TEX / 11

function drawBoard(deeds: ReadonlyArray<TyphuDeed | null>, colorOf: (owner: string) => string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = TEX
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#0f3d2a'
    ctx.fillRect(0, 0, TEX, TEX)
    ctx.fillStyle = '#d8ead9'
    ctx.fillRect(PX, PX, PX * 9, PX * 9)
    ctx.save()
    ctx.translate(TEX / 2, TEX / 2)
    ctx.rotate(-Math.PI / 4)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#1f9d55'
    ctx.font = 'bold 190px system-ui, sans-serif'
    ctx.fillText('CỜ TỶ PHÚ', 0, 0)
    ctx.restore()
    BOARD.forEach((sq, square) => {
      const { row, col } = cellOf(square)
      const x = col * PX
      const y = row * PX
      const deed = deeds[square]
      ctx.fillStyle = '#f4efdf'
      ctx.fillRect(x + 2, y + 2, PX - 4, PX - 4)
      const side = sideOf(square)
      if (sq.kind === 'lot' && side !== 'corner') {
        ctx.fillStyle = GROUP_COLORS[sq.group]
        const band = PX * 0.24
        if (side === 'bottom') ctx.fillRect(x + 2, y + 2, PX - 4, band)
        if (side === 'top') ctx.fillRect(x + 2, y + PX - 2 - band, PX - 4, band)
        if (side === 'left') ctx.fillRect(x + PX - 2 - band, y + 2, band, PX - 4)
        if (side === 'right') ctx.fillRect(x + 2, y + 2, band, PX - 4)
      }
      ctx.fillStyle = '#1d2a22'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 24px system-ui, sans-serif'
      const words = sq.name.split(' ')
      const lines: string[] = []
      for (const w of words) {
        const last = lines[lines.length - 1]
        if (last && ctx.measureText(`${last} ${w}`).width < PX - 20) lines[lines.length - 1] = `${last} ${w}`
        else lines.push(w)
      }
      lines.slice(0, 3).forEach((line, i) => ctx.fillText(line, x + PX / 2, y + PX * 0.45 + (i - (lines.length - 1) / 2) * 27, PX - 14))
      if (isBuyable(sq) && !deed?.owner) {
        ctx.font = '22px system-ui, sans-serif'
        ctx.fillStyle = '#4a5a50'
        ctx.fillText(money(sq.price), x + PX / 2, y + PX * 0.8)
      }
      if (deed?.owner) {
        ctx.strokeStyle = colorOf(deed.owner)
        ctx.lineWidth = 12
        ctx.strokeRect(x + 8, y + 8, PX - 16, PX - 16)
      }
      if (deed && deed.houses > 0) {
        if (deed.houses === 5) {
          ctx.fillStyle = '#c0392b'
          ctx.fillRect(x + PX / 2 - 26, y + PX * 0.68, 52, 30)
        } else {
          ctx.fillStyle = '#1f9d55'
          for (let i = 0; i < deed.houses; i++) ctx.fillRect(x + PX / 2 - 52 + i * 27, y + PX * 0.7, 22, 22)
        }
      }
      if (deed?.mortgaged) {
        ctx.fillStyle = 'rgba(10, 12, 20, 0.55)'
        ctx.fillRect(x + 2, y + 2, PX - 4, PX - 4)
        ctx.fillStyle = '#ffffff'
        ctx.font = 'bold 24px system-ui, sans-serif'
        ctx.fillText('CẦM CỐ', x + PX / 2, y + PX / 2)
      }
    })
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function BoardSlab({ state, infos, onSelect }: { state: TyphuState; infos: PlayerInfo[]; onSelect: (square: number) => void }) {
  const key = JSON.stringify(state.deeds) + infos.map((i) => i.color).join()
  const texture = useMemo(
    () => drawBoard(state.deeds, (owner) => infos.find((i) => i.player.username === owner)?.color ?? '#888888'),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redrawn only when the deeds or colours change
    [key],
  )
  useEffect(() => () => texture.dispose(), [texture])
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!e.uv) return
    e.stopPropagation()
    const col = Math.min(10, Math.floor(e.uv.x * 11))
    const row = Math.min(10, Math.floor((1 - e.uv.y) * 11))
    const sq = BOARD.findIndex((_, i) => {
      const c = cellOf(i)
      return c.row === row && c.col === col
    })
    if (sq >= 0) onSelect(sq)
  }
  return (
    <group>
      <mesh position={[0, TOP / 2, 0]} castShadow receiveShadow raycast={noRaycast}>
        <boxGeometry args={[SIZE + 0.5, TOP, SIZE + 0.5]} />
        <meshStandardMaterial color="#0f3d2a" roughness={0.5} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, TOP + 0.002, 0]} receiveShadow onClick={onClick}>
        <planeGeometry args={[SIZE, SIZE]} />
        <meshStandardMaterial map={texture} roughness={0.75} />
      </mesh>
    </group>
  )
}

function Highlight({ square }: { square: number | null }) {
  if (square === null) return null
  const { x, z } = cellCenter(square)
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, TOP + 0.01, z]} raycast={noRaycast}>
      <ringGeometry args={[CELL * 0.42, CELL * 0.5, 4, 1, Math.PI / 4]} />
      <meshBasicMaterial color="#f5c842" toneMapped={false} />
    </mesh>
  )
}

// --- tokens ----------------------------------------------------------------------------------

function Token({ info, target, active, scale, reducedMotion }: { info: PlayerInfo; target: { x: number; z: number }; active: boolean; scale: number; reducedMotion: boolean }) {
  const ref = useRef<Group>(null)
  const goal = useMemo(() => new Vector3(target.x, TOP, target.z), [target.x, target.z])
  useFrame(({ clock }, delta) => {
    const g = ref.current
    if (!g) return
    if (reducedMotion) g.position.copy(goal)
    else g.position.lerp(goal, Math.min(1, delta * 4))
    const travelling = g.position.distanceTo(goal) > 0.05
    g.position.y = TOP + (travelling && !reducedMotion ? Math.abs(Math.sin(clock.elapsedTime * 10)) * 0.25 : active && !reducedMotion ? Math.abs(Math.sin(clock.elapsedTime * 3)) * 0.08 : 0)
  })
  return (
    <group ref={ref} position={[target.x, TOP, target.z]}>
      <CharacterFigure id={info.characterId} color={info.color} scale={scale} />
    </group>
  )
}

function Tokens({ state, infos, reducedMotion }: { state: TyphuState; infos: PlayerInfo[]; reducedMotion: boolean }) {
  const alive = infos.filter((i) => !i.player.bankrupt)
  const turnName = state.players[state.turn]?.username
  return (
    <>
      {alive.map((info) => {
        const sharing = alive.filter((o) => o.player.position === info.player.position)
        const slot = sharing.indexOf(info)
        const n = sharing.length
        const c = cellCenter(info.player.position)
        const spread = n > 1 ? CELL * 0.22 : 0
        const angle = (slot / Math.max(1, n)) * Math.PI * 2
        return (
          <Token
            key={info.player.username}
            info={info}
            target={{ x: c.x + Math.cos(angle) * spread, z: c.z + Math.sin(angle) * spread }}
            active={info.player.username === turnName}
            scale={n > 2 ? 0.45 : 0.6}
            reducedMotion={reducedMotion}
          />
        )
      })}
    </>
  )
}

// --- camera ----------------------------------------------------------------------------------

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
    c.maxDistance = 34
    c.minPolarAngle = 0.2
    c.maxPolarAngle = Math.PI / 2.3
    c.target.set(0, 0, 0.5)
    controls.current = c
    return () => {
      c.dispose()
      controls.current = null
    }
  }, [camera, dom, reducedMotion])
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    const tan = Math.tan((38 * Math.PI) / 360)
    const dist = Math.max(11, Math.max(7.6 / (tan * aspect), 8.4 / tan) * 1.08)
    const dir = new Vector3(0, 0.82, 0.57).normalize()
    camera.position.copy(dir.multiplyScalar(dist)).add(new Vector3(0, 0, 0.5))
    controls.current?.update()
  }, [camera, size.width, size.height])
  useFrame(() => controls.current?.update())
  return null
}

function Scene({ theme, state, infos, selected, onSelect, reducedMotion }: Board3DProps) {
  const [small] = useState(isLowPower)
  const cur = infos[state.turn]
  const spot = useMemo(() => {
    if (!cur || state.phase === 'over') return null
    const c = cellCenter(cur.player.position)
    return { x: c.x, z: c.z, color: cur.color }
  }, [cur, state.phase])
  return (
    <>
      <Atmosphere theme={theme} />
      <Lights active={spot} reducedMotion={reducedMotion} shadowSize={small ? 1024 : 2048} seatLight={!small} theme={theme} />
      <Dust count={small ? 24 : 48} reducedMotion={reducedMotion} theme={theme} />
      <Backdrop theme={theme} reducedMotion={reducedMotion} lowPower={small} />
      {theme === 'room' && (
        <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={noRaycast}>
          <circleGeometry args={[26, 64]} />
          <meshStandardMaterial color="#5a3420" roughness={0.8} />
        </mesh>
      )}
      <BoardSlab state={state} infos={infos} onSelect={onSelect} />
      <Highlight square={selected} />
      <Tokens state={state} infos={infos} reducedMotion={reducedMotion} />
      <CameraRig reducedMotion={reducedMotion} />
    </>
  )
}

class GlBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('3D board failed', error, info.componentStack)
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

// Memoised: the match re-renders every second for its clock, the 3D scene only when its props change.
export default memo(function Board3D(props: Board3DProps & { fallback: ReactNode }) {
  const { fallback, ...rest } = props
  return (
    <div className="h-full w-full" role="group" aria-label="Bàn cờ tỷ phú 3D">
      <GlBoundary fallback={fallback}>
        <Canvas
          shadows={{ type: PCFShadowMap }}
          dpr={isLowPower() ? [1, 1.5] : [1, 2]}
          camera={{ fov: 38, near: 0.1, far: 140, position: [0, 16, 11] }}
          gl={{ alpha: true, antialias: true, powerPreference: 'default' }}
          style={{ touchAction: 'none' }}
          onCreated={({ gl }) => {
            gl.toneMapping = ACESFilmicToneMapping
            gl.toneMappingExposure = 1.05
            gl.outputColorSpace = SRGBColorSpace
          }}
        >
          <Scene {...rest} />
        </Canvas>
      </GlBoundary>
    </div>
  )
})
