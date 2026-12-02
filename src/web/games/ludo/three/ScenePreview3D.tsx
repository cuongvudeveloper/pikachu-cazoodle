// Live preview of a table backdrop (the room's `scene` setting) for the create-room and waiting-room
// settings forms: the empty board in the chosen scenery, seen from a low angle that shows the
// backdrop, with the camera swaying slowly. Lazily loaded through ./index.ts
// (LazyScenePreview3D) so three.js stays out of the main bundle. The canvas stays mounted while the
// chosen theme changes, so flipping through the options never creates a new WebGL context.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ACESFilmicToneMapping, SRGBColorSpace, Vector3 } from 'three'
import type { SceneTheme } from '../scenes'
import { Backdrop } from './Backdrops'
import { isLowPower } from './parts'
import { Atmosphere, Dust, Lights, Table } from './Scenery'

export interface ScenePreview3DProps {
  theme: SceneTheme
  reducedMotion: boolean
}

const SEAT_COLORS = ['#d7263d', '#3a86ff', '#06d6a0', '#ffbe0b']
const LOOK_AT = new Vector3(0, 2.5, -6)
const RADIUS = 27

function SwayingCamera({ reducedMotion }: { reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera)
  useFrame(({ clock }) => {
    const a = reducedMotion ? 0 : Math.sin(clock.elapsedTime * 0.22) * 0.38
    camera.position.set(Math.sin(a) * RADIUS, 10, Math.cos(a) * RADIUS)
    camera.lookAt(LOOK_AT)
  })
  return null
}

export default function ScenePreview3D({ theme, reducedMotion }: ScenePreview3DProps) {
  const low = isLowPower()
  return (
    <Canvas
      dpr={low ? [1, 1.25] : [1, 1.75]}
      camera={{ fov: 42, near: 0.1, far: 140, position: [0, 10, RADIUS] }}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
      onCreated={({ gl }) => {
        gl.toneMapping = ACESFilmicToneMapping
        gl.toneMappingExposure = 1.05
        gl.outputColorSpace = SRGBColorSpace
      }}
    >
      <Atmosphere theme={theme} />
      <Lights active={null} reducedMotion={reducedMotion} shadowSize={512} seatLight={false} theme={theme} />
      <Dust count={low ? 16 : 32} reducedMotion={reducedMotion} theme={theme} />
      <Backdrop theme={theme} reducedMotion={reducedMotion} lowPower={low} />
      <Table seatColors={SEAT_COLORS} viewSeat={0} theme={theme} />
      <SwayingCamera reducedMotion={reducedMotion} />
    </Canvas>
  )
}
