// Merges a static model built from many small meshes into one mesh per material. A character
// figure is ~50 primitive parts; drawn as-is, 16 pieces cost ~800 draw calls plus the same again
// in the shadow pass. Baked, each figure is a handful of meshes. Results are cached by key and
// shared by every piece with the same look, so the merge runs once per character/colour.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Matrix4, MeshBasicMaterial, type BufferGeometry, type Group, type Material, type Mesh } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

interface BakedPart {
  geometry: BufferGeometry
  material: Material
}

const cache = new Map<string, BakedPart[]>()
const failed = new Set<string>()
const _inv = new Matrix4()
const _m = new Matrix4()

function bake(root: Group): BakedPart[] | null {
  root.updateWorldMatrix(true, true)
  _inv.copy(root.matrixWorld).invert()
  const byMaterial = new Map<Material, BufferGeometry[]>()
  let ok = true
  root.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    if (Array.isArray(mesh.material)) {
      ok = false
      return
    }
    const geo = mesh.geometry.clone().applyMatrix4(_m.multiplyMatrices(_inv, mesh.matrixWorld))
    const list = byMaterial.get(mesh.material)
    if (list) list.push(geo)
    else byMaterial.set(mesh.material, [geo])
  })
  if (!ok) return null
  const parts: BakedPart[] = []
  for (const [material, geos] of byMaterial) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false)
    if (geos.length > 1) geos.forEach((g) => g.dispose())
    if (!merged) return null
    // Basic materials are created in JSX (labels) and disposed with the source tree: keep a copy.
    parts.push({ geometry: merged, material: material instanceof MeshBasicMaterial ? material.clone() : material })
  }
  return parts
}

/**
 * Renders `children` once, merges them and from then on draws only the merged meshes. `children`
 * must be static (no animation, no event handlers) and fully determined by `cacheKey`. Falls back
 * to the live tree if merging fails. Every merged mesh casts shadows; pass `receiveShadow` for
 * static scenery that pieces stand on.
 */
export function Baked({ cacheKey, children, receiveShadow = false }: { cacheKey: string; children: ReactNode; receiveShadow?: boolean }) {
  const [, setVersion] = useState(0)
  const src = useRef<Group>(null)
  const parts = cache.get(cacheKey)

  useLayoutEffect(() => {
    // Only a pass that rendered the source tree has work to do (another piece may have baked it meanwhile).
    if (!src.current || failed.has(cacheKey)) return
    if (!cache.has(cacheKey)) {
      const baked = bake(src.current)
      if (baked) cache.set(cacheKey, baked)
      else failed.add(cacheKey)
    }
    if (cache.has(cacheKey)) setVersion((v) => v + 1)
  }, [cacheKey])

  if (parts) {
    return (
      <group>
        {parts.map((p, i) => (
          <mesh key={i} geometry={p.geometry} material={p.material} castShadow receiveShadow={receiveShadow} dispose={null} />
        ))}
      </group>
    )
  }
  return <group ref={src}>{children}</group>
}
