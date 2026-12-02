// Large turntable view of one character, shown in the waiting room while picking. Lazily loaded
// through ./index.ts (LazyCharacterPreview3D) so three.js stays out of the main bundle.
// Drag to turn the figure; it spins slowly on its own unless the user prefers reduced motion.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { ACESFilmicToneMapping, SRGBColorSpace, type Group } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CharacterFigure } from './Figures'

export interface CharacterPreview3DProps {
  id: string
  color: string
  reducedMotion: boolean
}

const TARGET_Y = 0.45

function Turntable({ id, color, reducedMotion }: CharacterPreview3DProps) {
  const spin = useRef<Group>(null)
  const camera = useThree((s) => s.camera)
  const dom = useThree((s) => s.gl.domElement)
  const controls = useRef<OrbitControls | null>(null)

  useEffect(() => {
    const c = new OrbitControls(camera, dom)
    c.enablePan = false
    c.enableZoom = false
    c.enableDamping = !reducedMotion
    c.minPolarAngle = 0.9
    c.maxPolarAngle = 1.75
    c.target.set(0, TARGET_Y, 0)
    c.update()
    controls.current = c
    return () => {
      c.dispose()
      controls.current = null
    }
  }, [camera, dom, reducedMotion])

  useFrame((_, dt) => {
    if (spin.current && !reducedMotion) spin.current.rotation.y += dt * 0.6
    controls.current?.update()
  })

  return (
    <group ref={spin}>
      <CharacterFigure id={id} color={color} />
    </group>
  )
}

export default function CharacterPreview3D(props: CharacterPreview3DProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ fov: 30, near: 0.05, far: 20, position: [0, 0.75, 2.1] }}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
      style={{ touchAction: 'none' }}
      onCreated={({ gl }) => {
        gl.toneMapping = ACESFilmicToneMapping
        gl.toneMappingExposure = 1.1
        gl.outputColorSpace = SRGBColorSpace
      }}
    >
      <hemisphereLight args={['#ffe9cf', '#3a1c1c', 0.9]} />
      <directionalLight position={[2, 4, 3]} color="#fff0d8" intensity={2.4} />
      <directionalLight position={[-3, 2, 1]} color="#a9c1ff" intensity={0.6} />
      <directionalLight position={[0, 2, -3]} color="#ffb98a" intensity={1.1} />
      <Turntable {...props} />
    </Canvas>
  )
}
