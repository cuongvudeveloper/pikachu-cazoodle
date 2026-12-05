// Frame-rate guard shared by the full-screen 3D tables (Ludo, Cờ tỷ phú, Olympia). The canvas
// pixel ratio is capped (a full-screen canvas at 2x draws four times the pixels of 1x for little
// visible gain), and AdaptiveQuality lowers it further on slow GPUs. Once it is down to 1x and
// the frame rate is still low, the shadow map is refreshed every third frame instead of every frame.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { isLowPower } from './parts'

/** Highest pixel ratio the tables render at. */
export function maxDpr(): number {
  const device = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  return Math.max(1, Math.min(device, isLowPower() ? 1.25 : 1.5))
}

/** `dpr` prop for a table's <Canvas>. */
export function canvasDpr(): [number, number] {
  return [1, maxDpr()]
}

/** Shadow map size for the tables' key light. */
export function shadowSize(): number {
  return isLowPower() ? 512 : 1024
}

const DPR_STEP = 0.25
const SHADOW_EVERY = 3

/**
 * Keeps the frame rate up on slow GPUs: drops the pixel ratio a step when a second averages under
 * ~45 fps and climbs back after several smooth seconds; at 1x it also thins out shadow updates.
 */
export function AdaptiveQuality() {
  const setDpr = useThree((s) => s.setDpr)
  const gl = useThree((s) => s.gl)
  const acc = useRef({ max: maxDpr(), time: 0, frames: 0, dpr: maxDpr(), good: 0, needGood: 4, cheapShadows: false, tick: 0 })

  useEffect(
    () => () => {
      gl.shadowMap.autoUpdate = true
    },
    [gl],
  )

  useFrame((_, dt) => {
    const a = acc.current
    if (a.cheapShadows) {
      a.tick = (a.tick + 1) % SHADOW_EVERY
      if (a.tick === 0) gl.shadowMap.needsUpdate = true
    }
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
    if (fps < 45) {
      a.good = 0
      if (a.dpr > 1) {
        a.dpr = Math.max(1, a.dpr - DPR_STEP)
        a.needGood = Math.min(30, a.needGood * 2) // back off so it does not oscillate
        setDpr(a.dpr)
      } else if (!a.cheapShadows) {
        a.cheapShadows = true
        gl.shadowMap.autoUpdate = false
      }
    } else if (fps > 56) {
      if (++a.good < a.needGood) return
      a.good = 0
      if (a.cheapShadows) {
        a.cheapShadows = false
        gl.shadowMap.autoUpdate = true
      } else if (a.dpr < a.max) {
        a.dpr = Math.min(a.max, a.dpr + DPR_STEP)
        setDpr(a.dpr)
      }
    } else {
      a.good = 0
    }
  })
  return null
}
