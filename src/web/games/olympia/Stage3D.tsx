// 3D stage of the Olympia match (three.js via react-three-fiber). Lazily loaded: import it only
// through `LazyStage3D` in ./Match.tsx so three.js stays out of the main bundle.
//
// It reuses the Ludo table's look: the same sky, fog, lights and dust (../ludo/three/Scenery), the
// room's chosen backdrop (../ludo/three/Backdrops) and each contestant's character figure
// (../ludo/three/Figures). The Ludo board itself is replaced by a round stage with one podium per
// contestant. Purely presentational: no pointer interaction, the HUD is HTML on top.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ACESFilmicToneMapping, CanvasTexture, PCFShadowMap, SRGBColorSpace, SpriteMaterial, Vector3, type Group } from 'three'
import type { SceneTheme } from '../ludo/scenes'
import { Backdrop } from '../ludo/three/Backdrops'
import { CharacterFigure } from '../ludo/three/Figures'
import { Bx, Co, Cy, isLowPower, mix } from '../ludo/three/parts'
import { Atmosphere, Dust, Lights } from '../ludo/three/Scenery'
import { textOn } from '../ludo/seats'

export interface StagePodium {
  name: string
  badge: string
  color: string
  characterId: string | null
  score: number
  eliminated: boolean
}

export interface Stage3DProps {
  theme: SceneTheme
  podiums: StagePodium[]
  /** Contestant in the spotlight (answering, picking or holding the buzzer); null for nobody. */
  active: number | null
  /** Per contestant during a reveal: true right, false wrong, undefined nothing to show. */
  verdicts: ReadonlyArray<boolean | undefined>
  reducedMotion: boolean
}

const GOLD = '#e7b841'
const STAGE_BLUE = '#123a7a'
const PODIUM_Z = 1.2
const PODIUM_H = 1.25
const FIGURE_SCALE = 2.3
const LOOK_AT = new Vector3(0, 2.4, 0)
const noRaycast = () => null

function podiumX(i: number, n: number): number {
  const spacing = n <= 2 ? 4.6 : n === 3 ? 4.1 : 3.6
  return (i - (n - 1) / 2) * spacing
}

// --- canvas sprites --------------------------------------------------------------------------

/** Rounded rectangle path; plain rectangle where `roundRect` is missing (Safari < 16). */
function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
}

// Name plates change with every score: the cache keeps only the plates on stage (see `prunePlates`).
const plates = new Map<string, SpriteMaterial>()
const plateKey = (p: StagePodium): string => `${p.badge}|${p.name}|${p.score}|${p.color}|${p.eliminated}`
function prunePlates(keep: ReadonlySet<string>): void {
  for (const [key, m] of plates) {
    if (keep.has(key)) continue
    m.map?.dispose()
    m.dispose()
    plates.delete(key)
  }
}
function plateMaterial(podium: StagePodium): SpriteMaterial {
  const { badge, name, score, color, eliminated: dim } = podium
  const key = plateKey(podium)
  let m = plates.get(key)
  if (!m) {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = dim ? 'rgba(40, 40, 52, 0.9)' : 'rgba(8, 22, 54, 0.92)'
      ctx.strokeStyle = dim ? '#666a7a' : GOLD
      ctx.lineWidth = 10
      roundedRect(ctx, 8, 8, 496, 240, 40)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = color
      roundedRect(ctx, 28, 28, 120, 70, 30)
      ctx.fill()
      ctx.font = 'bold 40px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = textOn(color)
      ctx.fillText(badge, 88, 65, 104)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#f8f3e8'
      ctx.fillText(name.length > 14 ? `${name.slice(0, 13)}…` : name, 170, 65, 316)
      ctx.textAlign = 'center'
      ctx.font = 'bold 120px system-ui, sans-serif'
      ctx.fillStyle = dim ? '#9a9aa8' : GOLD
      ctx.fillText(String(score), 256, 172)
    }
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    m = new SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false, toneMapped: false })
    plates.set(key, m)
  }
  return m
}

const marks = new Map<string, SpriteMaterial>()
function markMaterial(right: boolean): SpriteMaterial {
  const key = String(right)
  let m = marks.get(key)
  if (!m) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = right ? '#2fa882' : '#d24a3e'
      ctx.beginPath()
      ctx.arc(128, 128, 116, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 30
      ctx.lineCap = 'round'
      ctx.beginPath()
      if (right) {
        ctx.moveTo(70, 132)
        ctx.lineTo(112, 176)
        ctx.lineTo(190, 86)
      } else {
        ctx.moveTo(84, 84)
        ctx.lineTo(172, 172)
        ctx.moveTo(172, 84)
        ctx.lineTo(84, 172)
      }
      ctx.stroke()
    }
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    m = new SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false, toneMapped: false })
    marks.set(key, m)
  }
  return m
}

// --- scenery ---------------------------------------------------------------------------------

/** Round two-tier stage with a gold rim, and the Olympia peak emblem behind the contestants. */
function StageSet() {
  return (
    <group>
      <Cy s={[10, 0.3]} p={[0, 0.15, 0]} c={mix(STAGE_BLUE, '#000000', 0.35)} coat={0.5} rough={0.35} receive />
      <Cy s={[10.15, 0.08]} p={[0, 0.31, 0]} c={GOLD} metal={0.7} rough={0.3} shadow={false} />
      <Cy s={[7.6, 0.12]} p={[0, 0.38, 0]} c={STAGE_BLUE} coat={0.7} rough={0.3} receive />
      <group position={[0, 0, -4.6]}>
        <Bx s={[0.5, 4.6, 0.5]} p={[-3.6, 2.3, 0]} c={mix(STAGE_BLUE, '#000000', 0.2)} coat={0.4} />
        <Bx s={[0.5, 4.6, 0.5]} p={[3.6, 2.3, 0]} c={mix(STAGE_BLUE, '#000000', 0.2)} coat={0.4} />
        <Bx s={[7.7, 0.4, 0.5]} p={[0, 4.6, 0]} c={GOLD} metal={0.6} rough={0.3} />
        <Co s={[2.3, 3.2]} p={[-0.9, 1.95, 0]} c={mix(STAGE_BLUE, '#ffffff', 0.15)} rough={0.4} />
        <Co s={[2.7, 4]} p={[0.8, 2.35, -0.1]} c={mix(STAGE_BLUE, '#ffffff', 0.3)} rough={0.4} />
        <Co s={[0.9, 1.2]} p={[0.8, 3.75, -0.05]} c="#f8f3e8" rough={0.5} shadow={false} />
      </group>
    </group>
  )
}

function Podium({ podium, x, active, verdict, reducedMotion }: { podium: StagePodium; x: number; active: boolean; verdict: boolean | undefined; reducedMotion: boolean }) {
  const figure = useRef<Group>(null)
  const ring = useRef<Group>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (figure.current) {
      figure.current.position.y = active && !reducedMotion ? Math.abs(Math.sin(t * 3.2)) * 0.18 : 0
      figure.current.rotation.y = reducedMotion ? 0 : Math.sin(t * 0.7 + x) * 0.12
    }
    if (ring.current) {
      ring.current.visible = active
      ring.current.rotation.y = reducedMotion ? 0 : t * 1.4
    }
  })
  const body = podium.eliminated ? '#4a4d5c' : podium.color
  return (
    <group position={[x, 0.44, PODIUM_Z]}>
      <Bx s={[2.1, PODIUM_H, 1.3]} p={[0, PODIUM_H / 2, 0]} c={mix(body, '#0a1430', 0.35)} coat={0.6} rough={0.35} receive />
      <Bx s={[2.2, 0.1, 1.4]} p={[0, PODIUM_H + 0.05, 0]} c={GOLD} metal={0.7} rough={0.3} />
      <Bx s={[1.7, 0.18, 0.04]} p={[0, PODIUM_H * 0.72, 0.67]} c={body} glow={podium.eliminated ? undefined : body} shadow={false} />
      <group ref={ring} position={[0, PODIUM_H + 0.12, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} raycast={noRaycast}>
          <torusGeometry args={[0.95, 0.05, 8, 40]} />
          <meshBasicMaterial color={GOLD} toneMapped={false} />
        </mesh>
      </group>
      <group ref={figure} position={[0, PODIUM_H + 0.1, 0]}>
        <CharacterFigure id={podium.characterId} color={podium.color} scale={FIGURE_SCALE} />
      </group>
      <sprite position={[0, -0.05 + PODIUM_H / 2, 1.05]} scale={[1.9, 0.95, 1]} material={plateMaterial(podium)} renderOrder={9} raycast={noRaycast} />
      {verdict !== undefined && <sprite position={[0, PODIUM_H + 3.4, 0]} scale={[0.9, 0.9, 1]} material={markMaterial(verdict)} renderOrder={10} raycast={noRaycast} />}
    </group>
  )
}

/** Fixed front camera that sways slowly; frames all podiums on narrow screens too. */
function Camera({ reducedMotion }: { reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const aspect = size.width / Math.max(1, size.height)
  const dist = aspect < 1 ? 15 + (1 - aspect) * 16 : 15
  useFrame(({ clock }) => {
    const a = reducedMotion ? 0 : Math.sin(clock.elapsedTime * 0.18) * 0.16
    camera.position.set(Math.sin(a) * dist, 6.2, Math.cos(a) * dist)
    camera.lookAt(LOOK_AT)
  })
  return null
}

function Scene({ theme, podiums, active, verdicts, reducedMotion }: Stage3DProps) {
  const [small] = useState(isLowPower)
  const n = podiums.length
  const spot = useMemo(() => (active === null || !podiums[active] ? null : { x: podiumX(active, n), z: PODIUM_Z, color: podiums[active].color }), [active, podiums, n])
  useEffect(() => prunePlates(new Set(podiums.map(plateKey))), [podiums])
  useEffect(() => () => prunePlates(new Set()), [])
  return (
    <>
      <Atmosphere theme={theme} />
      <Lights active={spot} reducedMotion={reducedMotion} shadowSize={small ? 1024 : 2048} seatLight={!small} theme={theme} />
      <Dust count={small ? 24 : 48} reducedMotion={reducedMotion} theme={theme} />
      <Backdrop theme={theme} reducedMotion={reducedMotion} lowPower={small} />
      <StageSet />
      {podiums.map((p, i) => (
        <Podium key={i} podium={p} x={podiumX(i, n)} active={active === i} verdict={verdicts[i]} reducedMotion={reducedMotion} />
      ))}
      <Camera reducedMotion={reducedMotion} />
    </>
  )
}

// Memoised: the match re-renders every few hundred ms for its countdown, the stage only when its props change.
export default memo(function Stage3D(props: Stage3DProps) {
  return (
    <div className="h-full w-full" aria-hidden="true">
      <Canvas
        shadows={{ type: PCFShadowMap }}
        dpr={isLowPower() ? [1, 1.5] : [1, 2]}
        camera={{ fov: 40, near: 0.1, far: 140, position: [0, 6.2, 15] }}
        gl={{ alpha: true, antialias: true, powerPreference: 'default' }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping
          gl.toneMappingExposure = 1.05
          gl.outputColorSpace = SRGBColorSpace
        }}
      >
        <Scene {...props} />
      </Canvas>
    </div>
  )
})
