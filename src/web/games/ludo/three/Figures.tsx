// Stylised toy figures for the Ludo characters (see shared/games/ludo/characters.ts). Each is the
// shared chibi body plus outfit colours, headgear and one signature prop; they are original
// low-poly models, not likenesses. Feet at y = 0, about 0.8 tall; the dispatcher also adds a
// base disc in the seat colour so every piece reads as "whose it is".
import type { ComponentType, ReactNode } from 'react'
import { Chibi, Cape, Glasses, Hair, Headband, Spikes } from './Chibi'
import { Bx, Co, Cy, Label, Sp, mat } from './parts'

const BLACK = '#17171a'
const GOLD = '#e8b923'
const SILVER = '#c3c9d1'

export interface FigureProps {
  /** Seat colour used for the base disc and the plain horse. */
  color: string
}

// --- sport ------------------------------------------------------------------------------------

function Messi() {
  return (
    <Chibi
      top="#7ec8f0"
      shorts="#101a3a"
      socks="#7ec8f0"
      shoes="#222222"
      head={<Hair c="#5b3a22" />}
      chest={[-0.09, 0, 0.09].map((x) => (
        <Bx key={x} s={[0.045, 0.27, 0.012]} p={[x, 0, 0]} c="#ffffff" />
      ))}
      body={<Label text="10" color="#101a3a" p={[0, 0.37, -0.088]} r={[0, Math.PI, 0]} />}
    />
  )
}

function Ronaldo() {
  return (
    <Chibi
      top="#c1121f"
      shorts="#1b7a3a"
      socks="#c1121f"
      head={<Hair c="#241811" />}
      chest={<Bx s={[0.1, 0.03, 0.01]} p={[0, 0.08, 0]} c={GOLD} />}
      body={<Label text="7" p={[0, 0.37, -0.088]} r={[0, Math.PI, 0]} />}
      right="hip"
    />
  )
}

// --- anime ------------------------------------------------------------------------------------

function Naruto() {
  return (
    <Chibi
      top="#f08a1d"
      bottom="#1f3f8f"
      sleeve="#f08a1d"
      head={
        <>
          <Hair c="#f4d03f" />
          <Spikes
            c="#f4d03f"
            list={[
              [0, 0.14, 0, 0, 0, 0.13],
              [-0.08, 0.12, 0.02, 0, 0.5, 0.12],
              [0.08, 0.12, 0.02, 0, -0.5, 0.12],
              [-0.13, 0.05, 0, 0, 1.0, 0.11],
              [0.13, 0.05, 0, 0, -1.0, 0.11],
            ]}
          />
          <Headband c="#1d3b8f" />
          {[-1, 1].flatMap((s) => [-0.02, 0.012].map((y) => <Bx key={`${s}${y}`} s={[0.05, 0.007, 0.006]} p={[s * 0.1, y - 0.02, 0.108]} r={[0, s * -0.7, 0]} c="#6b3f2a" shadow={false} />))}
        </>
      }
      right="out"
    />
  )
}

function Sasuke() {
  return (
    <Chibi
      top="#2c3a7a"
      bottom="#eceff4"
      head={
        <>
          <Hair c="#17171a" />
          <Spikes c="#17171a" list={[[-0.04, 0.14, -0.06, -0.5, 0.3, 0.14], [0.05, 0.14, -0.06, -0.5, -0.3, 0.14], [0, 0.12, -0.12, -0.9, 0, 0.14]]} />
          <Headband c="#1d3b8f" />
        </>
      }
      body={
        <group position={[0, 0.4, -0.12]} rotation={[0, 0, 0.7]}>
          <Bx s={[0.022, 0.5, 0.03]} c="#8f98a5" metal={0.8} rough={0.3} />
          <Bx s={[0.04, 0.12, 0.04]} p={[0, -0.28, 0]} c="#2b1d3d" />
        </group>
      }
    />
  )
}

function Sakura() {
  return (
    <Chibi
      top="#d6336c"
      bottom="#d6336c"
      dress
      shoes="#2a2a2a"
      head={
        <>
          <Hair c="#f48fb1" back={0.12} />
          <Headband c="#d62828" plate="#d62828" />
        </>
      }
      chest={<Bx s={[0.1, 0.07, 0.01]} p={[0, 0, 0]} c="#f7c6d8" />}
    />
  )
}

function Doraemon() {
  const blue = '#1f8fe0'
  return (
    <group>
      <Cy s={[0.05, 0.12]} p={[-0.07, 0.06, 0]} c={blue} />
      <Cy s={[0.05, 0.12]} p={[0.07, 0.06, 0]} c={blue} />
      <Sp s={[0.2, 0.2, 0.17]} p={[0, 0.3, 0]} c={blue} />
      <Sp s={[0.14, 0.14, 0.05]} p={[0, 0.27, 0.13]} c="#ffffff" />
      <Cy s={[0.08, 0.012]} p={[0, 0.25, 0.17]} r={[Math.PI / 2, 0, 0]} c="#dcdcdc" />
      <Sp s={[0.2, 0.19, 0.2]} p={[0, 0.58, 0]} c={blue} />
      <Sp s={[0.16, 0.14, 0.07]} p={[0, 0.54, 0.14]} c="#ffffff" />
      <Sp s={[0.045, 0.06, 0.02]} p={[-0.045, 0.66, 0.18]} c="#ffffff" shadow={false} />
      <Sp s={[0.045, 0.06, 0.02]} p={[0.045, 0.66, 0.18]} c="#ffffff" shadow={false} />
      <Sp s={0.015} p={[-0.03, 0.66, 0.2]} c={BLACK} shadow={false} />
      <Sp s={0.015} p={[0.03, 0.66, 0.2]} c={BLACK} shadow={false} />
      <Sp s={0.032} p={[0, 0.61, 0.21]} c="#e63946" />
      {[-1, 1].flatMap((s) => [0.57, 0.53].map((y) => <Bx key={`${s}${y}`} s={[0.1, 0.006, 0.006]} p={[s * 0.12, y, 0.19]} r={[0, 0, s * (y > 0.55 ? 0.15 : -0.15)]} c={BLACK} shadow={false} />))}
      <Cy s={[0.115, 0.03]} p={[0, 0.425, 0]} c="#e63946" />
      <Sp s={0.032} p={[0, 0.41, 0.115]} c={GOLD} metal={0.6} />
      <Sp s={0.04} p={[-0.2, 0.3, 0]} c="#ffffff" />
      <Sp s={0.04} p={[0.2, 0.3, 0]} c="#ffffff" />
      <Sp s={0.04} p={[0, 0.16, -0.19]} c="#e63946" />
    </group>
  )
}

function Nobita() {
  return (
    <Chibi
      top="#f4d03f"
      bottom="#2a3d7a"
      shorts="#2a3d7a"
      socks="#f1c7a1"
      shoes="#f2f2f2"
      head={
        <>
          <Hair c="#17171a" />
          <Glasses />
        </>
      }
    />
  )
}

function Xuka() {
  return (
    <Chibi
      top="#f7a1b5"
      bottom="#f7a1b5"
      dress
      shoes="#c0392b"
      head={
        <>
          <Hair c="#3a2415" back={0.1} />
          <Sp s={[0.03, 0.03, 0.03]} p={[0.12, 0.12, -0.02]} c="#f7a1b5" />
        </>
      }
      chest={<Bx s={[0.1, 0.03, 0.01]} p={[0, 0.07, 0]} c="#ffffff" />}
      right="wide"
    />
  )
}

// --- business ---------------------------------------------------------------------------------

function Suit({ jacket, tie, hair, extra, glasses = false, right }: { jacket: string; tie: string; hair: ReactNode; extra?: ReactNode; glasses?: boolean; right?: ReactNode }) {
  return (
    <Chibi
      top={jacket}
      bottom={jacket}
      shoes={BLACK}
      head={
        <>
          {hair}
          {glasses && <Glasses />}
        </>
      }
      chest={
        <>
          <Bx s={[0.07, 0.2, 0.008]} p={[0, 0.03, 0]} c="#f6f6f6" />
          <Bx s={[0.032, 0.17, 0.014]} p={[0, 0.01, 0.004]} c={tie} />
        </>
      }
      rightItem={right}
      body={extra}
    />
  )
}

function Trump() {
  return (
    <Suit
      jacket="#1c2541"
      tie="#c1121f"
      hair={
        <>
          <Hair c="#f2c75c" y={0.045} />
          <Bx s={[0.17, 0.04, 0.1]} p={[0, 0.125, 0.05]} r={[0.25, 0, 0]} c="#f2c75c" rough={0.85} />
        </>
      }
    />
  )
}

function Vuong() {
  return (
    <Suit
      jacket="#243b53"
      tie="#2a9d8f"
      glasses
      hair={<Hair c="#17171a" y={0.03} />}
      right={
        <group position={[0, -0.05, 0]}>
          <Bx s={[0.14, 0.1, 0.04]} c="#6b4423" />
          <Bx s={[0.05, 0.02, 0.045]} p={[0, 0.06, 0]} c={GOLD} metal={0.6} />
        </group>
      }
    />
  )
}

function Jensen() {
  return (
    <Chibi
      top={BLACK}
      bottom="#2a2d34"
      shoes="#111111"
      head={
        <>
          <Hair c="#15151a" />
          <Glasses rim="#5a5f6a" />
        </>
      }
      chest={<Bx s={[0.07, 0.2, 0.008]} p={[0, 0.03, 0]} c="#efefef" />}
      right="forward"
      rightItem={
        <group position={[0, -0.02, 0.05]}>
          <Bx s={[0.2, 0.012, 0.1]} c="#76b900" />
          <Cy s={[0.035, 0.016]} p={[-0.05, 0.012, 0]} c="#1d1d1d" />
          <Cy s={[0.035, 0.016]} p={[0.05, 0.012, 0]} c="#1d1d1d" />
        </group>
      }
    />
  )
}

// --- heroes -----------------------------------------------------------------------------------

function IronMan() {
  return (
    <Chibi
      top="#b3141c"
      bottom="#b3141c"
      shoes={GOLD}
      sleeve="#b3141c"
      hand={GOLD}
      skin="#b3141c"
      eyes={false}
      head={
        <>
          <Sp s={[0.16, 0.16, 0.16]} c="#b3141c" metal={0.6} rough={0.35} />
          <Bx s={[0.19, 0.12, 0.03]} p={[0, -0.01, 0.13]} c={GOLD} metal={0.7} rough={0.3} />
          <Bx s={[0.05, 0.012, 0.01]} p={[-0.045, 0.02, 0.148]} c="#bff3ff" glow="#7be0ff" shadow={false} />
          <Bx s={[0.05, 0.012, 0.01]} p={[0.045, 0.02, 0.148]} c="#bff3ff" glow="#7be0ff" shadow={false} />
        </>
      }
      chest={
        <>
          <Cy s={[0.05, 0.012]} p={[0, 0.06, 0.004]} r={[Math.PI / 2, 0, 0]} c="#bff3ff" glow="#7be0ff" />
          <Bx s={[0.28, 0.06, 0.01]} p={[0, -0.09, 0]} c={GOLD} metal={0.6} />
        </>
      }
      right="out"
    />
  )
}

function Captain() {
  return (
    <Chibi
      top="#1d4ed8"
      bottom="#1d3a8a"
      shoes="#7f1d1d"
      head={
        <>
          <Sp s={[0.16, 0.15, 0.16]} p={[0, 0.03, -0.02]} c="#1d4ed8" />
          <Bx s={[0.03, 0.04, 0.012]} p={[0, 0.1, 0.12]} c="#ffffff" />
          <Bx s={[0.02, 0.12, 0.02]} p={[-0.145, -0.01, 0.02]} c="#ffffff" />
        </>
      }
      chest={
        <>
          <Cy s={[0.06, 0.01]} p={[0, 0.04, 0.003]} r={[Math.PI / 2, 0, 0]} c="#ffffff" />
          <Bx s={[0.28, 0.035, 0.01]} p={[0, -0.04, 0]} c="#c1121f" />
          <Bx s={[0.28, 0.035, 0.01]} p={[0, -0.09, 0]} c="#ffffff" />
        </>
      }
      leftItem={
        <group position={[-0.06, 0.04, 0.03]} rotation={[0, 0, Math.PI / 2]}>
          <Cy s={[0.15, 0.03]} c="#c1121f" metal={0.4} />
          <Cy s={[0.115, 0.034]} c="#ffffff" metal={0.4} />
          <Cy s={[0.08, 0.038]} c="#c1121f" metal={0.4} />
          <Cy s={[0.05, 0.042]} c="#1d4ed8" metal={0.4} />
        </group>
      }
    />
  )
}

function Thor() {
  return (
    <Chibi
      top="#5a6270"
      bottom="#2b2f38"
      shoes="#3a2a1d"
      sleeve="#5a6270"
      head={<Hair c="#f0cd6a" back={0.16} />}
      chest={
        <>
          <Cy s={[0.04, 0.01]} p={[-0.06, 0.03, 0.003]} r={[Math.PI / 2, 0, 0]} c={SILVER} metal={0.7} />
          <Cy s={[0.04, 0.01]} p={[0.06, 0.03, 0.003]} r={[Math.PI / 2, 0, 0]} c={SILVER} metal={0.7} />
        </>
      }
      body={<Cape c="#c1121f" len={0.5} />}
      rightItem={
        <group position={[0, 0.02, 0]}>
          <Cy s={[0.014, 0.26]} p={[0, 0.06, 0]} c="#6b4423" />
          <Bx s={[0.16, 0.09, 0.09]} p={[0, 0.2, 0]} c="#8d96a3" metal={0.8} rough={0.3} />
        </group>
      }
      right="hip"
    />
  )
}

function Batman() {
  return (
    <Chibi
      top="#3a3f4b"
      bottom="#23262e"
      shoes={BLACK}
      sleeve="#2b2e37"
      head={
        <>
          <Sp s={[0.16, 0.15, 0.16]} p={[0, 0.04, -0.02]} c={BLACK} />
          <Co s={[0.035, 0.1]} p={[-0.07, 0.17, 0]} c={BLACK} />
          <Co s={[0.035, 0.1]} p={[0.07, 0.17, 0]} c={BLACK} />
          <Bx s={[0.17, 0.05, 0.02]} p={[0, 0.04, 0.12]} c={BLACK} />
        </>
      }
      chest={<Sp s={[0.06, 0.035, 0.01]} p={[0, 0.04, 0]} c={GOLD} />}
      body={
        <>
          <Cape c="#101014" len={0.5} w={0.34} />
          <Bx s={[0.29, 0.03, 0.18]} p={[0, 0.25, 0]} c={GOLD} />
        </>
      }
    />
  )
}

function Superman() {
  return (
    <Chibi
      top="#1f5fd0"
      bottom="#1f5fd0"
      shoes="#c1121f"
      head={<Hair c="#14141a" />}
      chest={
        <>
          <Bx s={[0.09, 0.09, 0.01]} p={[0, 0.04, 0]} r={[0, 0, Math.PI / 4]} c={GOLD} />
          <Bx s={[0.29, 0.03, 0.01]} p={[0, -0.1, 0]} c="#c1121f" />
        </>
      }
      body={<Cape c="#c1121f" len={0.55} />}
      right="up"
      left="hip"
    />
  )
}

function WonderWoman() {
  return (
    <Chibi
      top="#c1121f"
      bottom="#1d3f9a"
      shorts="#1d3f9a"
      socks="#f1c7a1"
      shoes="#b3141c"
      head={
        <>
          <Hair c="#17171a" back={0.2} />
          <Bx s={[0.14, 0.02, 0.012]} p={[0, 0.085, 0.142]} c={GOLD} metal={0.7} rough={0.3} />
        </>
      }
      chest={<Bx s={[0.2, 0.05, 0.01]} p={[0, 0.07, 0]} c={GOLD} metal={0.6} />}
      leftItem={<Cy s={[0.05, 0.03]} p={[0, 0.06, 0]} c={GOLD} metal={0.7} />}
      rightItem={
        <group position={[0.02, -0.02, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh material={mat(GOLD, 0.3, 0.7)} castShadow>
            <torusGeometry args={[0.08, 0.012, 6, 18]} />
          </mesh>
        </group>
      }
      right="out"
    />
  )
}

function Kratos() {
  const ash = '#e3d9d0'
  return (
    <Chibi
      skin={ash}
      top={ash}
      bottom="#4a3322"
      shoes="#2b1d12"
      sleeve={ash}
      hand={ash}
      head={
        <>
          <Bx s={[0.03, 0.17, 0.012]} p={[0, 0.0, 0.147]} c="#b3141c" shadow={false} />
          <Sp s={[0.12, 0.07, 0.1]} p={[0, -0.085, 0.07]} c="#4a3322" />
        </>
      }
      chest={
        <>
          <Bx s={[0.29, 0.04, 0.01]} p={[0, 0.0, 0]} r={[0, 0, 0.5]} c="#6b4423" />
          <Bx s={[0.28, 0.04, 0.01]} p={[0, -0.1, 0]} c="#4a3322" />
        </>
      }
      rightItem={
        <group position={[0, -0.02, 0]}>
          <Bx s={[0.02, 0.2, 0.02]} p={[0, 0.02, 0]} c="#6b4423" />
          <Bx s={[0.12, 0.08, 0.02]} p={[0.05, 0.1, 0]} c="#aeb6c2" metal={0.8} rough={0.3} />
        </group>
      }
      leftItem={<Cy s={[0.012, 0.3]} p={[0, -0.1, 0]} c="#c1121f" glow="#c1121f" />}
      right="hip"
    />
  )
}

function Spiderman() {
  const red = '#d11a2a'
  return (
    <Chibi
      skin={red}
      top={red}
      bottom="#1f3f9f"
      shoes={red}
      sleeve={red}
      hand={red}
      eyes={false}
      head={
        <>
          <Sp s={[0.045, 0.06, 0.02]} p={[-0.06, 0.02, 0.134]} r={[0, 0, 0.35]} c="#ffffff" shadow={false} />
          <Sp s={[0.045, 0.06, 0.02]} p={[0.06, 0.02, 0.134]} r={[0, 0, -0.35]} c="#ffffff" shadow={false} />
          <Cy s={[0.153, 0.005]} p={[0, 0.0, 0]} c="#7a0d17" shadow={false} />
          <Cy s={[0.153, 0.005]} p={[0, 0.07, 0]} c="#7a0d17" shadow={false} />
        </>
      }
      chest={<Sp s={[0.035, 0.05, 0.01]} p={[0, 0.03, 0]} c={BLACK} />}
      right="forward"
      left="hip"
    />
  )
}

// --- k-pop ------------------------------------------------------------------------------------

/** Handheld microphone (arm-local: extends along the held hand). */
function Mic({ c = '#2b2b30' }: { c?: string }) {
  return (
    <group position={[0, -0.03, 0]}>
      <Cy s={[0.016, 0.12]} p={[0, -0.03, 0]} c={c} />
      <Sp s={0.034} p={[0, -0.1, 0]} c="#b9c0c8" metal={0.7} rough={0.35} />
    </group>
  )
}

/** Dark sunglasses (head-local). */
function Shades({ c = '#111114' }: { c?: string }) {
  return (
    <>
      <Bx s={[0.07, 0.04, 0.012]} p={[-0.055, 0.015, 0.146]} c={c} rough={0.2} shadow={false} />
      <Bx s={[0.07, 0.04, 0.012]} p={[0.055, 0.015, 0.146]} c={c} rough={0.2} shadow={false} />
      <Bx s={[0.05, 0.01, 0.01]} p={[0, 0.025, 0.15]} c={c} shadow={false} />
    </>
  )
}

/** Small flower pin on the chest (torso-local). */
function Daisy({ p }: { p: [number, number, number] }) {
  return (
    <group position={p}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Sp key={i} s={[0.018, 0.018, 0.006]} p={[Math.cos((i * 2 * Math.PI) / 5) * 0.022, Math.sin((i * 2 * Math.PI) / 5) * 0.022, 0]} c="#ffffff" shadow={false} />
      ))}
      <Sp s={[0.014, 0.014, 0.008]} p={[0, 0, 0.004]} c={GOLD} shadow={false} />
    </group>
  )
}

function GDragon() {
  return (
    <Chibi
      top="#141418"
      bottom="#1f1f25"
      shoes="#f2f2f2"
      head={
        <>
          <Hair c="#f3e3a1" />
          <Bx s={[0.2, 0.05, 0.06]} p={[0.02, 0.09, 0.1]} r={[0.3, 0, -0.25]} c="#f3e3a1" rough={0.85} />
          <Shades />
        </>
      }
      chest={
        <>
          <Bx s={[0.07, 0.2, 0.008]} p={[0, 0.02, 0]} c="#2e2e36" />
          <Daisy p={[-0.075, 0.06, 0.008]} />
        </>
      }
      right="forward"
      rightItem={<Mic />}
    />
  )
}

function Taeyang() {
  return (
    <Chibi
      top="#f4f4f4"
      bottom="#2c2c34"
      sleeve="#f1c7a1"
      shoes="#111111"
      head={
        <>
          <Sp s={[0.152, 0.13, 0.152]} p={[0, 0.03, -0.03]} c="#2a2a2e" rough={0.9} />
          <Spikes
            c="#17171a"
            list={[
              [0, 0.14, 0.06, 0.3, 0, 0.1],
              [0, 0.15, 0, 0, 0, 0.12],
              [0, 0.13, -0.07, -0.3, 0, 0.1],
            ]}
          />
        </>
      }
      chest={<Bx s={[0.14, 0.018, 0.01]} p={[0, 0.08, 0]} r={[0, 0, 0.15]} c={GOLD} metal={0.7} rough={0.3} />}
      right="up"
      left="forward"
      leftItem={<Mic />}
    />
  )
}

function Daesung() {
  return (
    <Chibi
      top="#2a2f45"
      bottom="#2a2f45"
      shoes={BLACK}
      head={
        <>
          <Hair c="#4a3020" />
          <Bx s={[0.07, 0.012, 0.01]} p={[0, -0.05, 0.142]} c="#7a2a2a" shadow={false} />
        </>
      }
      chest={
        <>
          <Bx s={[0.07, 0.2, 0.008]} p={[0, 0.03, 0]} c="#f6f6f6" />
          <Bx s={[0.06, 0.03, 0.014]} p={[0, 0.115, 0.004]} c="#c1121f" />
        </>
      }
      right="forward"
      rightItem={<Mic />}
      left="wide"
    />
  )
}

function Top() {
  return (
    <Chibi
      top="#3b2a4f"
      bottom="#1b1b22"
      shoes={BLACK}
      head={
        <>
          <Hair c="#6d4aa3" y={0.04} />
          <Bx s={[0.17, 0.035, 0.09]} p={[0, 0.12, 0.04]} r={[0.2, 0, 0]} c="#6d4aa3" rough={0.85} />
          <Shades c="#1a1030" />
        </>
      }
      chest={<Bx s={[0.07, 0.2, 0.008]} p={[0, 0.03, 0]} c="#d9d2e6" />}
      body={<Cape c="#2a1d3a" len={0.42} w={0.3} />}
      right="hip"
      left="forward"
      leftItem={<Mic />}
    />
  )
}

// --- horse ------------------------------------------------------------------------------------

/** Plain horse piece, painted in the seat colour. */
export function HorseFigure({ color }: FigureProps) {
  const dark = '#2b1d12'
  return (
    <group>
      {[-0.07, 0.07].flatMap((x) => [-0.14, 0.14].map((z) => <Cy key={`${x}${z}`} s={[0.032, 0.24]} p={[x, 0.12, z]} c={color} />))}
      <Sp s={[0.12, 0.13, 0.22]} p={[0, 0.32, 0]} c={color} />
      <Cy s={[0.06, 0.26]} p={[0, 0.5, 0.17]} r={[0.5, 0, 0]} c={color} />
      <Sp s={[0.07, 0.07, 0.12]} p={[0, 0.65, 0.3]} r={[0.5, 0, 0]} c={color} />
      <Co s={[0.025, 0.07]} p={[-0.035, 0.74, 0.22]} c={color} />
      <Co s={[0.025, 0.07]} p={[0.035, 0.74, 0.22]} c={color} />
      <Bx s={[0.03, 0.2, 0.06]} p={[0, 0.58, 0.12]} r={[0.5, 0, 0]} c={dark} />
      <Sp s={0.014} p={[-0.06, 0.68, 0.3]} c={BLACK} shadow={false} />
      <Sp s={0.014} p={[0.06, 0.68, 0.3]} c={BLACK} shadow={false} />
      <Cy s={[0.02, 0.2]} p={[0, 0.3, -0.27]} r={[-0.5, 0, 0]} c={dark} />
    </group>
  )
}

/** Dispatch table: character id -> model. Keep in sync with LUDO_CHARACTERS (a test checks it). */
export const FIGURES: Readonly<Record<string, ComponentType<FigureProps>>> = {
  messi: Messi,
  ronaldo: Ronaldo,
  naruto: Naruto,
  sasuke: Sasuke,
  sakura: Sakura,
  doraemon: Doraemon,
  nobita: Nobita,
  xuka: Xuka,
  trump: Trump,
  vuong: Vuong,
  ironman: IronMan,
  captain: Captain,
  thor: Thor,
  batman: Batman,
  superman: Superman,
  wonderwoman: WonderWoman,
  jensen: Jensen,
  kratos: Kratos,
  spiderman: Spiderman,
  gdragon: GDragon,
  taeyang: Taeyang,
  daesung: Daesung,
  top: Top,
  horse: HorseFigure,
}

/** Model component for a character id; ids without a dedicated model (e.g. the legacy faker,
 *  neymar, mbappe...) get a recognisable jersey figure in the same style, unknown ids the horse. */
export function figureFor(id: string | null | undefined): ComponentType<FigureProps> {
  if (id && FIGURES[id]) return FIGURES[id]
  if (id && LEGACY_JERSEYS[id]) return LEGACY_JERSEYS[id]
  return HorseFigure
}

function jersey(top: string, shorts: string, hair: string, num: string): ComponentType<FigureProps> {
  return function Jersey() {
    return (
      <Chibi
        top={top}
        shorts={shorts}
        socks={top}
        bottom={shorts}
        head={<Hair c={hair} />}
        body={<Label text={num} p={[0, 0.37, -0.088]} r={[0, Math.PI, 0]} />}
      />
    )
  }
}

/** Legacy ids kept for stored choices; simple numbered jerseys. */
const LEGACY_JERSEYS: Readonly<Record<string, ComponentType<FigureProps>>> = {
  faker: jersey('#c1121f', '#17171a', '#17171a', 'T1'),
  neymar: jersey('#f4d03f', '#1d4ed8', '#c9a227', '10'),
  mbappe: jersey('#1d3f9a', '#ffffff', '#17171a', '7'),
  haaland: jersey('#7ec8f0', '#ffffff', '#f0cd6a', '9'),
  quanghai: jersey('#c1121f', '#c1121f', '#17171a', '19'),
  son: jersey('#ffffff', '#101a3a', '#17171a', '7'),
}

export function isKnownFigure(id: string): boolean {
  return id in FIGURES || id in LEGACY_JERSEYS
}

export interface CharacterFigureProps {
  id: string | null | undefined
  color: string
  /** Scale of the whole figure (1 = fits one cell). */
  scale?: number
}

/** A character on a coloured base disc; falls back to the horse for unknown ids. */
export function CharacterFigure({ id, color, scale = 1 }: CharacterFigureProps) {
  const Model = figureFor(id)
  return (
    <group scale={scale}>
      <Cy s={[0.27, 0.05]} p={[0, 0.025, 0]} c={color} rough={0.5} />
      <Cy s={[0.29, 0.015]} p={[0, 0.007, 0]} c="#2b2418" rough={0.8} shadow={false} />
      <group position={[0, 0.05, 0]}>
        <Model color={color} />
      </group>
    </group>
  )
}
