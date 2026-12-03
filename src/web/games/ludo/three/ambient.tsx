// Ambient building blocks shared by the outdoor backdrops (./Backdrops, ./Holidays): additive glow
// points, instanced tree groves placed around the clearing and drifting flakes or petals. Nothing
// here takes pointer events; animations stop when motion is reduced.
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, BufferAttribute, BufferGeometry, type InstancedMesh, type MeshStandardMaterial, Object3D, type Texture } from 'three'
import { glowTexture, rng } from './Scenery'

export const noRaycast = () => null

/** Points cloud sharing the soft glow sprite, additive and unaffected by fog. */
export function GlowPoints({ geometry, size, opacity = 1, sizeAttenuation = true, color = '#ffffff' }: { geometry: BufferGeometry; size: number; opacity?: number; sizeAttenuation?: boolean; color?: string }) {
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

export function pointsGeometry(positions: Float32Array, colors?: Float32Array): BufferGeometry {
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  if (colors) geo.setAttribute('color', new BufferAttribute(colors, 3))
  return geo
}

/** Tree placements (x, z, scale, turn): around the clearing, none between the board and the viewer. */
export function treeRing(seed: number, n: number): ReadonlyArray<[number, number, number, number]> {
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

/** Instanced trees: every part is one instanced mesh placed at each of `trees`. */
export function Grove({ trees, parts }: { trees: ReadonlyArray<[number, number, number, number]>; parts: ReadonlyArray<[BufferGeometry, MeshStandardMaterial]> }) {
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

const SNOW_SPREAD = 22
const SNOW_TOP = 14

/** Flakes (or petals) drifting down over the clearing. Frozen in place when motion is reduced. */
export function Snowfall({ reducedMotion, lowPower, color, size = 0.22, density = 1, seed = 13 }: { reducedMotion: boolean; lowPower: boolean; color?: string; size?: number; density?: number; seed?: number }) {
  const count = Math.round((lowPower ? 320 : 700) * density)
  const { geometry, seeds } = useMemo(() => {
    const rand = rng(seed)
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
  }, [count, seed])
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
