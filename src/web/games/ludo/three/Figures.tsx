// Stylised toy figures for the Ludo characters (see shared/games/ludo/characters.ts). Each is the
// shared chibi body plus outfit colours, headgear, signature props and a trademark pose; they are original
// low-poly models, not likenesses. Feet at y = 0, about 0.8 tall; the dispatcher also stands each
// on a base in its stable's colours (seat colour rim, field-tinted top) so every piece on the track
// reads as "whose it is".
import type { ComponentType, ReactNode } from 'react'
import { Baked } from './bake'
import { Chibi, Cape, Glasses, Hair, Headband, Spikes, type Pose } from './Chibi'
import { Bx, Co, Cy, Label, Sp, mat, mix } from './parts'

const BLACK = '#17171a'
const GOLD = '#e8b923'
const SILVER = '#c3c9d1'

export interface FigureProps {
  /** Seat colour used for the base disc and the plain horse. */
  color: string
}

// --- shared props -----------------------------------------------------------------------------

/** Wraps a hand-held item for the 'forward' pose so its local y points up and z points ahead. */
function Held({ children, p }: { children: ReactNode; p?: [number, number, number] }) {
  return (
    <group position={p} rotation={[Math.PI / 2, 0, 0]}>
      {children}
    </group>
  )
}

/** Football resting by the right foot (body-local). */
function Ball({ p = [0.13, 0.055, 0.15] }: { p?: [number, number, number] }) {
  return (
    <group position={p}>
      <Sp s={0.055} c="#f6f6f6" rough={0.5} />
      {(
        [
          [0, 0.03, 0.046],
          [0.045, 0.005, 0.03],
          [-0.042, 0.01, 0.032],
          [0.02, -0.035, 0.04],
          [0, 0.054, 0],
        ] as const
      ).map((q, i) => (
        <Sp key={i} s={0.016} p={[q[0], q[1], q[2]]} c={BLACK} shadow={false} />
      ))}
    </group>
  )
}

/** Beard covering the jaw (head-local); `full` adds a moustache. */
function Beard({ c, full = false }: { c: string; full?: boolean }) {
  return (
    <>
      <Sp s={full ? [0.125, 0.08, 0.1] : [0.115, 0.06, 0.09]} p={[0, -0.085, 0.07]} c={c} rough={0.9} />
      {full && <Bx s={[0.07, 0.014, 0.01]} p={[0, -0.03, 0.142]} c={c} rough={0.9} shadow={false} />}
    </>
  )
}

/** Small mouth (head-local); `smile` draws a wide grin with teeth. */
function Mouth({ smile = false }: { smile?: boolean }) {
  return smile ? (
    <>
      <Sp s={[0.055, 0.03, 0.012]} p={[0, -0.06, 0.135]} c="#7a1f1f" shadow={false} />
      <Bx s={[0.07, 0.014, 0.01]} p={[0, -0.05, 0.142]} c="#ffffff" shadow={false} />
    </>
  ) : (
    <Bx s={[0.045, 0.01, 0.01]} p={[0, -0.06, 0.14]} c="#8a3a2f" shadow={false} />
  )
}

/** Coloured irises over the default eyes (head-local), e.g. Sharingan red. */
function Irises({ c, pupil = BLACK }: { c: string; pupil?: string }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Sp s={[0.024, 0.028, 0.012]} p={[s * 0.055, 0.01, 0.144]} c={c} shadow={false} />
          <Sp s={[0.01, 0.012, 0.01]} p={[s * 0.055, 0.01, 0.153]} c={pupil} shadow={false} />
        </group>
      ))}
    </>
  )
}

/** Glowing energy ball held in the palm (arm-local). */
function EnergyBall({ c, core = '#ffffff', r = 0.07 }: { c: string; core?: string; r?: number }) {
  return (
    <group position={[0, -0.06, 0]}>
      <Sp s={r} c={c} glow={c} rough={0.2} shadow={false} />
      <Sp s={r * 0.5} c={core} glow={core} shadow={false} />
    </group>
  )
}

// --- sport ------------------------------------------------------------------------------------

function Messi() {
  return (
    <Chibi
      top="#7ec8f0"
      shorts="#101a3a"
      socks="#7ec8f0"
      shoes="#222222"
      head={
        <>
          <Hair c="#5b3a22" />
          <Beard c="#5b3a22" full />
        </>
      }
      chest={[-0.09, 0, 0.09].map((x) => (
        <Bx key={x} s={[0.045, 0.27, 0.012]} p={[x, 0, 0]} c="#ffffff" />
      ))}
      body={
        <>
          <Label text="10" color="#101a3a" p={[0, 0.37, -0.088]} r={[0, Math.PI, 0]} />
          <Ball />
        </>
      }
      // Both hands pointing to the sky: his trademark celebration.
      right="up"
      left="up"
    />
  )
}

function Ronaldo() {
  return (
    <Chibi
      top="#c1121f"
      shorts="#1b7a3a"
      socks="#c1121f"
      head={
        <>
          <Hair c="#241811" y={0.04} />
          <Bx s={[0.14, 0.05, 0.08]} p={[0, 0.13, 0.07]} r={[0.45, 0, 0]} c="#241811" rough={0.4} />
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Bx s={[0.1, 0.03, 0.01]} p={[0, 0.08, 0]} c={GOLD} />
          <Label text="CR7" color={GOLD} p={[0, -0.04, 0.008]} size={0.12} />
        </>
      }
      body={
        <>
          <Label text="7" p={[0, 0.37, -0.088]} r={[0, Math.PI, 0]} />
          <Ball />
        </>
      }
      // The "Siuuu" landing: arms flung wide and down.
      right="wide"
      left="wide"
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
          <Irises c="#3a8dde" />
          <Mouth smile />
          {[-1, 1].flatMap((s) => [-0.02, 0.012].map((y) => <Bx key={`${s}${y}`} s={[0.05, 0.007, 0.006]} p={[s * 0.1, y - 0.02, 0.108]} r={[0, s * -0.7, 0]} c="#6b3f2a" shadow={false} />))}
        </>
      }
      chest={
        <>
          <Bx s={[0.28, 0.07, 0.01]} p={[0, 0.1, 0]} c="#17171a" />
          <Bx s={[0.02, 0.2, 0.012]} p={[0, -0.02, 0]} c="#e6e6e6" metal={0.5} />
        </>
      }
      // Rasengan spinning in his palm.
      right="forward"
      rightItem={<EnergyBall c="#4cc9f0" />}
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
          {/* Sharingan */}
          <Irises c="#d62828" />
        </>
      }
      chest={<Bx s={[0.08, 0.14, 0.008]} p={[0, 0.06, 0]} c="#f1c7a1" />}
      body={
        <>
          <group position={[0, 0.4, -0.12]} rotation={[0, 0, 0.7]}>
            <Bx s={[0.022, 0.5, 0.03]} c="#8f98a5" metal={0.8} rough={0.3} />
            <Bx s={[0.04, 0.12, 0.04]} p={[0, -0.28, 0]} c="#2b1d3d" />
          </group>
          {/* Purple rope belt */}
          <Cy s={[0.16, 0.035]} p={[0, 0.245, 0]} c="#6d3fa8" rough={0.9} />
        </>
      }
      // Chidori crackling in his hand.
      left="forward"
      leftItem={
        <group>
          <EnergyBall c="#9fd8ff" r={0.06} />
          {[0, 1.2, 2.4, 3.6, 4.8].map((a) => (
            <Bx key={a} s={[0.012, 0.012, 0.11]} p={[0, -0.06, 0]} r={[a, a * 0.7, 0]} c="#e0f4ff" glow="#9fd8ff" shadow={false} />
          ))}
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
      hand="#2a2a2a"
      head={
        <>
          <Hair c="#f48fb1" back={0.16} />
          <Bx s={[0.12, 0.08, 0.04]} p={[-0.07, 0.07, 0.11]} r={[0.3, 0, 0.3]} c="#f48fb1" rough={0.85} />
          <Headband c="#d62828" plate="#d62828" />
          <Irises c="#3fae5a" />
          {/* Forehead seal */}
          <Sp s={[0.016, 0.016, 0.006]} p={[0, 0.03, 0.147]} r={[0, 0, Math.PI / 4]} c="#8b3fd1" shadow={false} />
        </>
      }
      chest={<Bx s={[0.1, 0.07, 0.01]} p={[0, 0, 0]} c="#f7c6d8" />}
      // White circle crest on her back.
      body={<Cy s={[0.06, 0.008]} p={[0, 0.38, -0.088]} r={[Math.PI / 2, 0, 0]} c="#ffffff" shadow={false} />}
      // Super-strength punch: fist raised and glowing.
      right="up"
      rightItem={<Sp s={0.055} c="#ffd1e3" glow="#ff8fc0" shadow={false} />}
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
      {/* Big smile */}
      <Sp s={[0.08, 0.04, 0.02]} p={[0, 0.5, 0.2]} c="#c1121f" shadow={false} />
      {[-1, 1].flatMap((s) => [0.57, 0.53].map((y) => <Bx key={`${s}${y}`} s={[0.1, 0.006, 0.006]} p={[s * 0.12, y, 0.19]} r={[0, 0, s * (y > 0.55 ? 0.15 : -0.15)]} c={BLACK} shadow={false} />))}
      <Cy s={[0.115, 0.03]} p={[0, 0.425, 0]} c="#e63946" />
      <Sp s={0.032} p={[0, 0.41, 0.115]} c={GOLD} metal={0.6} />
      <Sp s={0.04} p={[-0.2, 0.3, 0]} c="#ffffff" />
      <Sp s={0.04} p={[0.2, 0.3, 0]} c="#ffffff" />
      {/* Dorayaki in the right paw */}
      <Cy s={[0.055, 0.035]} p={[0.2, 0.36, 0.04]} r={[1.2, 0, 0]} c="#b0702c" />
      <Sp s={0.04} p={[0, 0.16, -0.19]} c="#e63946" />
      {/* Bamboo-copter on top */}
      <Cy s={[0.012, 0.07]} p={[0, 0.8, 0]} c={GOLD} />
      <Bx s={[0.24, 0.012, 0.03]} p={[0, 0.84, 0]} r={[0, 0.4, 0]} c="#f4d03f" />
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
          <Mouth />
        </>
      }
      chest={<Bx s={[0.16, 0.035, 0.012]} p={[0, 0.115, 0]} c="#ffffff" />}
      // Holding up yet another zero-mark test paper.
      right="forward"
      body={
        <group position={[0.18, 0.47, 0.22]} rotation={[-0.2, 0, 0]}>
          <Bx s={[0.15, 0.18, 0.006]} c="#fbfbf4" />
          <Label text="0" color="#d62828" p={[0, 0, 0.005]} size={0.14} />
        </group>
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
          <Hair c="#3a2415" />
          {/* Low pigtails with pink ribbons */}
          {[-1, 1].map((s) => (
            <group key={s}>
              <Sp s={[0.05, 0.07, 0.05]} p={[s * 0.15, -0.05, -0.04]} c="#3a2415" rough={0.85} />
              <Sp s={[0.03, 0.022, 0.03]} p={[s * 0.15, 0.015, -0.04]} c="#f7a1b5" />
            </group>
          ))}
          <Mouth smile />
        </>
      }
      chest={<Bx s={[0.1, 0.03, 0.01]} p={[0, 0.07, 0]} c="#ffffff" />}
      // Violin under the chin, bow in hand.
      body={
        <group position={[-0.1, 0.5, 0.12]} rotation={[0.2, 0, 0.9]}>
          <Sp s={[0.06, 0.085, 0.025]} c="#8b4513" rough={0.4} />
          <Bx s={[0.02, 0.14, 0.012]} p={[0, 0.13, 0]} c="#3a2415" />
        </group>
      }
      left="forward"
      right="forward"
      rightItem={<Cy s={[0.006, 0.26]} p={[0, -0.02, 0]} r={[0, 0, 1.3]} c="#d9c7a0" shadow={false} />}
    />
  )
}

// --- business ---------------------------------------------------------------------------------

function Suit({
  jacket,
  tie,
  hair,
  extra,
  glasses = false,
  skin,
  tieLen = 0.17,
  right,
  rightPose,
  left,
  leftPose,
}: {
  jacket: string
  tie: string
  hair: ReactNode
  extra?: ReactNode
  glasses?: boolean
  skin?: string
  tieLen?: number
  right?: ReactNode
  rightPose?: Pose
  left?: ReactNode
  leftPose?: Pose
}) {
  return (
    <Chibi
      top={jacket}
      bottom={jacket}
      shoes={BLACK}
      skin={skin}
      head={
        <>
          {hair}
          {glasses && <Glasses />}
        </>
      }
      chest={
        <>
          <Bx s={[0.07, 0.2, 0.008]} p={[0, 0.03, 0]} c="#f6f6f6" />
          <Bx s={[0.032, tieLen, 0.014]} p={[0, 0.095 - tieLen / 2, 0.004]} c={tie} />
        </>
      }
      rightItem={right}
      right={rightPose}
      leftItem={left}
      left={leftPose}
      body={extra}
    />
  )
}

function Trump() {
  return (
    <Suit
      jacket="#1c2541"
      tie="#c1121f"
      tieLen={0.27}
      skin="#f0b27a"
      hair={
        <>
          <Hair c="#f2c75c" y={0.045} />
          <Bx s={[0.17, 0.04, 0.1]} p={[0, 0.125, 0.05]} r={[0.25, 0, 0]} c="#f2c75c" rough={0.85} />
          <Bx s={[0.05, 0.012, 0.01]} p={[0, -0.06, 0.14]} c="#c0604a" shadow={false} />
        </>
      }
      // Thumbs up.
      rightPose="forward"
      right={
        <Held>
          <Cy s={[0.016, 0.06]} p={[0, 0.05, 0]} c="#f0b27a" />
        </Held>
      }
      extra={<Bx s={[0.02, 0.025, 0.01]} p={[-0.08, 0.44, 0.092]} c="#c1121f" />}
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
      // Showing off a small electric car model.
      leftPose="forward"
      left={
        <Held p={[0, -0.02, 0]}>
          <Bx s={[0.09, 0.04, 0.16]} p={[0, 0.04, 0]} c="#0f766e" metal={0.5} rough={0.3} />
          <Bx s={[0.08, 0.035, 0.08]} p={[0, 0.075, -0.01]} c="#b8e1dc" rough={0.2} />
          {[-1, 1].flatMap((x) => [-0.05, 0.05].map((z) => <Cy key={`${x}${z}`} s={[0.018, 0.012]} p={[x * 0.047, 0.02, z]} r={[0, 0, Math.PI / 2]} c={BLACK} />))}
        </Held>
      }
    />
  )
}

function Jensen() {
  const leather = '#0d0d10'
  return (
    <Chibi
      top={leather}
      bottom="#2a2d34"
      shoes="#111111"
      head={
        <>
          <Hair c="#3b3b42" y={0.03} />
          <Glasses rim="#5a5f6a" />
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Bx s={[0.07, 0.2, 0.008]} p={[0, 0.03, 0]} c="#1f1f24" />
          {/* Signature leather jacket: glossy lapels and a silver zip */}
          {[-1, 1].map((s) => (
            <Bx key={s} s={[0.06, 0.16, 0.012]} p={[s * 0.06, 0.05, 0.004]} r={[0, 0, s * -0.25]} c="#26262c" rough={0.2} metal={0.3} />
          ))}
          <Bx s={[0.01, 0.22, 0.012]} p={[0.04, -0.02, 0.006]} c={SILVER} metal={0.8} rough={0.3} />
        </>
      }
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
      // Repulsor blast from the palm, boot thruster glowing.
      right="forward"
      rightItem={<EnergyBall c="#7be0ff" r={0.045} />}
      body={<Sp s={[0.05, 0.02, 0.05]} p={[-0.065, 0.005, 0.02]} c="#ffd27a" glow="#ffb347" shadow={false} />}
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
          <Label text="A" p={[0, 0.1, 0.135]} r={[-0.5, 0, 0]} size={0.08} />
          {/* Helmet wings */}
          {[-1, 1].map((s) => (
            <Bx key={s} s={[0.012, 0.05, 0.07]} p={[s * 0.16, 0.06, 0]} r={[0.5, 0, 0]} c="#ffffff" />
          ))}
          <Mouth />
        </>
      }
      chest={
        <>
          <Label text="★" p={[0, 0.04, 0.008]} size={0.15} />
          <Bx s={[0.28, 0.035, 0.01]} p={[0, -0.06, 0]} c="#c1121f" />
          <Bx s={[0.28, 0.035, 0.01]} p={[0, -0.1, 0]} c="#ffffff" />
        </>
      }
      leftItem={
        <group position={[-0.06, 0.04, 0.03]} rotation={[0, 0, Math.PI / 2]}>
          <Cy s={[0.15, 0.03]} c="#c1121f" metal={0.4} />
          <Cy s={[0.115, 0.034]} c="#ffffff" metal={0.4} />
          <Cy s={[0.08, 0.038]} c="#c1121f" metal={0.4} />
          <Cy s={[0.05, 0.042]} c="#1d4ed8" metal={0.4} />
          <Label text="★" p={[0, 0.023, 0]} r={[-Math.PI / 2, 0, 0]} size={0.07} />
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
      head={
        <>
          <Hair c="#f0cd6a" back={0.16} />
          <Beard c="#d9b14f" full />
        </>
      }
      chest={
        <>
          <Cy s={[0.04, 0.01]} p={[-0.06, 0.03, 0.003]} r={[Math.PI / 2, 0, 0]} c={SILVER} metal={0.7} />
          <Cy s={[0.04, 0.01]} p={[0.06, 0.03, 0.003]} r={[Math.PI / 2, 0, 0]} c={SILVER} metal={0.7} />
        </>
      }
      body={<Cape c="#c1121f" len={0.5} />}
      // Hammer raised and crackling with lightning.
      rightItem={
        <group position={[0, 0.02, 0]}>
          <Cy s={[0.014, 0.12]} p={[0, -0.04, 0]} c="#6b4423" />
          <Bx s={[0.16, 0.09, 0.09]} p={[0, -0.13, 0]} c="#8d96a3" metal={0.8} rough={0.3} />
          {[-1, 1].map((s) => (
            <Bx key={s} s={[0.01, 0.12, 0.01]} p={[s * 0.1, -0.17, 0]} r={[0, 0, s * 0.6]} c="#e0f4ff" glow="#9fd8ff" shadow={false} />
          ))}
        </group>
      }
      right="up"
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
      hand={BLACK}
      head={
        <>
          <Sp s={[0.16, 0.15, 0.16]} p={[0, 0.04, -0.02]} c={BLACK} />
          <Co s={[0.035, 0.1]} p={[-0.07, 0.17, 0]} c={BLACK} />
          <Co s={[0.035, 0.1]} p={[0.07, 0.17, 0]} c={BLACK} />
          <Bx s={[0.17, 0.05, 0.02]} p={[0, 0.04, 0.12]} c={BLACK} />
          <Bx s={[0.04, 0.01, 0.01]} p={[0, -0.065, 0.135]} c="#8a3a2f" shadow={false} />
        </>
      }
      chest={
        <>
          <Sp s={[0.075, 0.04, 0.01]} p={[0, 0.04, 0]} c={GOLD} />
          {/* Bat emblem */}
          <Bx s={[0.02, 0.03, 0.012]} p={[0, 0.04, 0.004]} c={BLACK} shadow={false} />
          {[-1, 1].map((s) => (
            <Bx key={s} s={[0.045, 0.015, 0.012]} p={[s * 0.03, 0.045, 0.004]} r={[0, 0, s * -0.3]} c={BLACK} shadow={false} />
          ))}
        </>
      }
      body={
        <>
          <Cape c="#101014" len={0.55} w={0.4} />
          <Bx s={[0.29, 0.03, 0.18]} p={[0, 0.25, 0]} c={GOLD} />
        </>
      }
      // Batarang ready to throw.
      right="forward"
      rightItem={
        <Held>
          <Bx s={[0.12, 0.02, 0.006]} p={[0, 0.04, 0]} c="#2b2e37" metal={0.6} />
        </Held>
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
      head={
        <>
          <Hair c="#14141a" />
          {/* Forehead curl */}
          <Sp s={[0.02, 0.03, 0.015]} p={[0.02, 0.1, 0.13]} r={[0, 0, 0.5]} c="#14141a" shadow={false} />
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Bx s={[0.1, 0.1, 0.01]} p={[0, 0.04, 0]} r={[0, 0, Math.PI / 4]} c={GOLD} />
          <Label text="S" color="#c1121f" p={[0, 0.04, 0.008]} size={0.11} />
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
          <Label text="★" color="#d62828" p={[0, 0.088, 0.152]} size={0.05} />
        </>
      }
      chest={
        <>
          <Bx s={[0.2, 0.05, 0.01]} p={[0, 0.07, 0]} c={GOLD} metal={0.6} />
          <Bx s={[0.08, 0.05, 0.012]} p={[0, 0.03, 0.002]} r={[0, 0, Math.PI / 4]} c={GOLD} metal={0.6} />
        </>
      }
      body={<Bx s={[0.12, 0.04, 0.01]} p={[0, 0.25, 0.088]} c={GOLD} metal={0.6} />}
      // Bracelet raised to block, glowing lasso in the other hand.
      left="up"
      leftItem={<Cy s={[0.05, 0.03]} p={[0, 0.06, 0]} c={SILVER} metal={0.8} rough={0.3} />}
      rightItem={
        <>
          <Cy s={[0.05, 0.03]} p={[0, 0.06, 0]} c={SILVER} metal={0.8} rough={0.3} />
          <group position={[0.02, -0.02, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
            <mesh material={mat('#ffd75e', 0.3, 0.4, '#ffb000')} castShadow>
              <torusGeometry args={[0.08, 0.012, 6, 18]} />
            </mesh>
          </group>
        </>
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
          <Bx s={[0.03, 0.12, 0.012]} p={[-0.11, 0.04, 0.1]} r={[0, -0.8, 0]} c="#b3141c" shadow={false} />
          <Sp s={[0.12, 0.07, 0.1]} p={[0, -0.085, 0.07]} c="#4a3322" />
          <Bx s={[0.1, 0.012, 0.01]} p={[0, 0.045, 0.14]} c="#3a2a1d" shadow={false} />
        </>
      }
      chest={
        <>
          <Bx s={[0.29, 0.04, 0.01]} p={[0, 0.0, 0]} r={[0, 0, 0.5]} c="#6b4423" />
          <Bx s={[0.28, 0.04, 0.01]} p={[0, -0.1, 0]} c="#4a3322" />
          <Bx s={[0.04, 0.27, 0.01]} p={[0.06, 0, 0]} c="#b3141c" />
        </>
      }
      // Silver pauldron over the left shoulder.
      body={<Sp s={[0.08, 0.05, 0.09]} p={[-0.18, 0.49, 0]} c={SILVER} metal={0.8} rough={0.35} />}
      // Frost axe in one hand...
      rightItem={
        <group position={[0, -0.02, 0]}>
          <Bx s={[0.02, 0.2, 0.02]} p={[0, 0.02, 0]} c="#6b4423" />
          <Bx s={[0.12, 0.08, 0.02]} p={[0.05, 0.1, 0]} c="#c9e7ff" metal={0.8} rough={0.3} glow="#4a8fd1" />
        </group>
      }
      // ...and a chained fire blade in the other.
      leftItem={
        <group>
          <Cy s={[0.012, 0.3]} p={[0, -0.1, 0]} c="#c1121f" glow="#ff5a1f" />
          <Co s={[0.03, 0.12]} p={[0, -0.3, 0]} r={[Math.PI, 0, 0]} c="#d9d9d9" metal={0.8} glow="#ff5a1f" />
        </group>
      }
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
          {/* Web lines: latitude rings plus meridians */}
          {[-0.07, 0, 0.07].map((y) => (
            <Cy key={y} s={[Math.sqrt(0.0234 - y * y), 0.005]} p={[0, y, 0]} c="#7a0d17" shadow={false} />
          ))}
          {[0, Math.PI / 3, (2 * Math.PI) / 3].map((a) => (
            <Cy key={a} s={[0.153, 0.005]} r={[Math.PI / 2, a, 0]} c="#7a0d17" shadow={false} />
          ))}
        </>
      }
      chest={
        <>
          <Sp s={[0.035, 0.05, 0.01]} p={[0, 0.03, 0]} c={BLACK} />
          {[-1, 1].flatMap((s) => [0.5, -0.5].map((a) => <Bx key={`${s}${a}`} s={[0.08, 0.008, 0.008]} p={[s * 0.04, 0.03 + a * 0.04, 0.004]} r={[0, 0, s * a]} c={BLACK} shadow={false} />))}
        </>
      }
      // Web-shooter pose with a strand of web.
      right="forward"
      rightItem={<Cy s={[0.006, 0.3]} p={[0, -0.18, 0]} c="#f2f2f2" shadow={false} />}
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

/** Small flower pin (local xy plane, facing +z). */
function Daisy({ p, r = 0.022 }: { p: [number, number, number]; r?: number }) {
  return (
    <group position={p}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Sp key={i} s={[r * 0.8, r * 0.8, 0.006]} p={[Math.cos((i * 2 * Math.PI) / 5) * r, Math.sin((i * 2 * Math.PI) / 5) * r, 0]} c="#ffffff" shadow={false} />
      ))}
      <Sp s={[r * 0.65, r * 0.65, 0.008]} p={[0, 0, 0.004]} c={GOLD} shadow={false} />
    </group>
  )
}

/** Pearl necklace hanging from the collar (torso-local). */
function Pearls() {
  return (
    <>
      {Array.from({ length: 9 }, (_, i) => {
        const t = -Math.PI / 2 + (i * Math.PI) / 8
        return <Sp key={i} s={0.013} p={[0.09 * Math.sin(t), 0.125 - 0.07 * Math.cos(t), 0.008]} c="#f5f1e6" rough={0.25} shadow={false} />
      })}
    </>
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
          {/* Long black hair, dyed red at the ends, falling past the shoulders under the hat. */}
          <Hair c={BLACK} back={0.24} />
          <Sp s={[0.14, 0.07, 0.065]} p={[0, -0.235, -0.105]} c="#dc2626" rough={0.8} />
          <Bx s={[0.2, 0.05, 0.06]} p={[0.02, 0.09, 0.1]} r={[0.3, 0, -0.25]} c={BLACK} rough={0.85} />
          {[-1, 1].map((s) => (
            <group key={`h${s}`}>
              <Sp s={[0.045, 0.11, 0.05]} p={[s * 0.138, -0.06, 0.02]} c={BLACK} rough={0.8} />
              <Sp s={[0.04, 0.075, 0.045]} p={[s * 0.13, -0.16, 0.0]} c="#dc2626" rough={0.8} />
            </group>
          ))}
          <Shades />
          {[-1, 1].map((s) => (
            <Sp key={s} s={0.014} p={[s * 0.15, -0.045, 0]} c={SILVER} metal={0.9} rough={0.2} shadow={false} />
          ))}
        </>
      }
      chest={
        <>
          <Bx s={[0.07, 0.2, 0.008]} p={[0, 0.02, 0]} c="#2e2e36" />
          <Pearls />
          <Daisy p={[-0.085, -0.03, 0.008]} r={0.028} />
        </>
      }
      // Daisy-print bucket hat.
      body={
        <group position={[0, 0.79, -0.01]}>
          <Cy s={[0.13, 0.08]} c="#f3f0e6" />
          <Cy s={[0.19, 0.012]} p={[0, -0.04, 0]} c="#f3f0e6" />
          <Daisy p={[0, 0, 0.13]} r={0.018} />
        </group>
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
      sleeve="#e8b48a"
      skin="#e8b48a"
      shoes="#111111"
      head={
        <>
          {/* White hair slicked straight back off the forehead. */}
          <Sp s={[0.155, 0.13, 0.155]} p={[0, 0.045, -0.035]} c="#f4f4f0" rough={0.45} />
          <Spikes
            c="#ffffff"
            list={[
              [-0.06, 0.13, 0.07, -1.25, 0.1, 0.15],
              [0, 0.14, 0.08, -1.3, 0, 0.16],
              [0.06, 0.13, 0.07, -1.25, -0.1, 0.15],
              [-0.09, 0.09, 0.03, -1.35, 0.35, 0.13],
              [0.09, 0.09, 0.03, -1.35, -0.35, 0.13],
            ]}
          />
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Bx s={[0.14, 0.018, 0.01]} p={[0, 0.08, 0]} r={[0, 0, 0.15]} c={GOLD} metal={0.7} rough={0.3} />
          {/* Sun emblem (his name means "sun") */}
          <Sp s={[0.035, 0.035, 0.008]} p={[0, -0.02, 0.004]} c="#ffb020" glow="#ff8c00" shadow={false} />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <Bx key={i} s={[0.008, 0.025, 0.006]} p={[Math.sin((i * Math.PI) / 4) * 0.055, -0.02 + Math.cos((i * Math.PI) / 4) * 0.055, 0.004]} r={[0, 0, (-i * Math.PI) / 4]} c="#ffb020" glow="#ff8c00" shadow={false} />
          ))}
        </>
      }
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
      eyes={false}
      head={
        <>
          <Hair c="#2563eb" />
          {/* Crescent eye-smile */}
          {[-1, 1].flatMap((s) => [-1, 1].map((d) => <Bx key={`${s}${d}`} s={[0.03, 0.008, 0.01]} p={[s * 0.055 + d * 0.012, 0.012, 0.143]} r={[0, 0, d * -0.6]} c="#1c1c1c" shadow={false} />))}
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Bx s={[0.07, 0.2, 0.008]} p={[0, 0.03, 0]} c="#f6f6f6" />
          {[-1, 1].map((s) => (
            <Bx key={s} s={[0.035, 0.03, 0.014]} p={[s * 0.02, 0.115, 0.004]} r={[0, 0, s * 0.3]} c="#c1121f" />
          ))}
        </>
      }
      right="forward"
      rightItem={<Mic />}
      // Cheerful wave.
      left="up"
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
          <Hair c="#f5f5f5" y={0.04} />
          <Bx s={[0.17, 0.035, 0.09]} p={[0, 0.12, 0.04]} r={[0.2, 0, 0]} c="#f5f5f5" rough={0.85} />
          <Shades c="#1a1030" />
          <Bx s={[0.04, 0.01, 0.01]} p={[0.015, -0.06, 0.14]} r={[0, 0, 0.2]} c="#8a3a2f" shadow={false} />
        </>
      }
      chest={
        <>
          <Bx s={[0.07, 0.2, 0.008]} p={[0, 0.03, 0]} c="#d9d2e6" />
          <Bx s={[0.025, 0.04, 0.012]} p={[0, 0.115, 0.004]} c={GOLD} metal={0.7} />
        </>
      }
      body={<Cape c="#2a1d3a" len={0.42} w={0.3} />}
      // Collector's glass of red wine.
      right="forward"
      rightItem={
        <Held>
          <Cy s={[0.006, 0.06]} p={[0, 0.03, 0]} c="#e8f1f5" rough={0.1} shadow={false} />
          <Co s={[0.04, 0.06]} p={[0, 0.09, 0]} r={[Math.PI, 0, 0]} c="#7a1030" rough={0.2} />
        </Held>
      }
      left="forward"
      leftItem={<Mic />}
    />
  )
}

function Jennie() {
  return (
    <Chibi
      top="#17171a"
      bottom="#f9a8d4"
      dress
      shoes="#f5f5f5"
      head={
        <>
          {/* Long dark hair with wispy bangs and a pink bow. */}
          <Hair c="#2b1a12" back={0.2} />
          <Bx s={[0.2, 0.045, 0.05]} p={[0, 0.09, 0.115]} r={[0.35, 0, 0]} c="#2b1a12" rough={0.85} />
          {[-1, 1].map((s) => (
            <Sp key={s} s={[0.04, 0.12, 0.05]} p={[s * 0.13, -0.08, 0.02]} c="#2b1a12" rough={0.85} />
          ))}
          {[-1, 1].map((s) => (
            <Sp key={`b${s}`} s={[0.035, 0.025, 0.02]} p={[0.07 + s * 0.03, 0.13, 0.08]} c="#ec4899" shadow={false} />
          ))}
          <Mouth smile />
        </>
      }
      chest={
        <>
          {/* White collar over the black top. */}
          <Bx s={[0.16, 0.04, 0.008]} p={[0, 0.11, 0]} c="#ffffff" />
          <Pearls />
        </>
      }
      // Mic in one hand, a cheeky wave with the other.
      right="forward"
      rightItem={<Mic c="#f9a8d4" />}
      left="up"
    />
  )
}

function Jisoo() {
  return (
    <Chibi
      top="#be123c"
      bottom="#881337"
      dress
      shoes={BLACK}
      head={
        <>
          {/* Sleek black hair with straight-cut bangs and red lips. */}
          <Hair c="#121014" back={0.22} />
          <Bx s={[0.22, 0.05, 0.05]} p={[0, 0.085, 0.12]} r={[0.25, 0, 0]} c="#121014" rough={0.85} />
          {[-1, 1].map((s) => (
            <Sp key={s} s={[0.04, 0.13, 0.05]} p={[s * 0.135, -0.08, 0.02]} c="#121014" rough={0.85} />
          ))}
          <Sp s={[0.03, 0.014, 0.01]} p={[0, -0.06, 0.14]} c="#c81e3c" shadow={false} />
        </>
      }
      chest={<Bx s={[0.12, 0.03, 0.01]} p={[0, 0.11, 0]} c="#fecdd3" />}
      // Red rose held up, mic in the other hand.
      right="forward"
      rightItem={
        <Held>
          <Cy s={[0.006, 0.1]} p={[0, 0.05, 0]} c="#15803d" shadow={false} />
          <Sp s={0.03} p={[0, 0.11, 0]} c="#dc2626" rough={0.6} />
        </Held>
      }
      left="forward"
      leftItem={<Mic />}
    />
  )
}

// --- team -------------------------------------------------------------------------------------

/** Company lanyard with a name card showing the badge text (torso-local). */
function Lanyard({ text, c }: { text: string; c: string }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <Bx key={s} s={[0.012, 0.14, 0.006]} p={[s * 0.04, 0.06, 0.006]} r={[0, 0, s * 0.3]} c={c} shadow={false} />
      ))}
      <Bx s={[0.09, 0.11, 0.008]} p={[0, -0.05, 0.01]} c="#ffffff" />
      <Bx s={[0.09, 0.025, 0.009]} p={[0, -0.007, 0.011]} c={c} shadow={false} />
      <Label text={text} color="#17171a" p={[0, -0.065, 0.016]} size={0.05} />
    </>
  )
}

/** Open laptop (arm-local, for the 'forward' pose). */
function Laptop({ c = '#9aa3ad' }: { c?: string }) {
  return (
    <Held p={[0, -0.04, 0.04]}>
      <Bx s={[0.2, 0.012, 0.14]} c={c} metal={0.6} rough={0.35} />
      <group position={[0, 0.006, -0.07]} rotation={[-0.35, 0, 0]}>
        <Bx s={[0.2, 0.13, 0.01]} p={[0, 0.065, 0]} c={c} metal={0.6} rough={0.35} />
        <Bx s={[0.18, 0.11, 0.004]} p={[0, 0.065, 0.006]} c="#1e3a5f" glow="#3b82f6" shadow={false} />
      </group>
    </Held>
  )
}

/** Coffee mug (arm-local). */
function Mug({ c }: { c: string }) {
  return (
    <Held p={[0, -0.03, 0]}>
      <Cy s={[0.04, 0.08]} p={[0, 0.04, 0]} c={c} />
      <Cy s={[0.034, 0.005]} p={[0, 0.081, 0]} c="#4a2c1a" shadow={false} />
      <Cy s={[0.022, 0.012]} p={[0.048, 0.04, 0]} r={[Math.PI / 2, 0, 0]} c={c} />
    </Held>
  )
}

/** Smartphone (arm-local). */
function Phone() {
  return (
    <Held p={[0, -0.03, 0]}>
      <Bx s={[0.06, 0.11, 0.012]} p={[0, 0.05, 0]} c="#1c1c22" />
      <Bx s={[0.05, 0.095, 0.004]} p={[0, 0.05, 0.007]} c="#60a5fa" glow="#2563eb" shadow={false} />
    </Held>
  )
}

const TITANIUM = '#d6d1c8'

/**
 * Big flagship phone held up for a selfie (arm-local): the screen faces the holder, so the viewer
 * sees the back with its full-width camera plateau, three lenses and a flash.
 */
function ProMax() {
  return (
    <Held p={[0, -0.02, 0]}>
      <Bx s={[0.078, 0.16, 0.014]} p={[0, 0.07, 0]} c={TITANIUM} metal={0.75} rough={0.3} />
      <Bx s={[0.07, 0.15, 0.004]} p={[0, 0.07, -0.008]} c="#111827" glow="#a78bfa" shadow={false} />
      <Bx s={[0.078, 0.045, 0.008]} p={[0, 0.125, 0.01]} c={TITANIUM} metal={0.75} rough={0.3} shadow={false} />
      {[
        [-0.022, 0.135],
        [-0.022, 0.113],
        [0.0, 0.124],
      ].map(([x, y]) => (
        <group key={`${x}${y}`}>
          <Cy s={[0.0105, 0.006]} p={[x!, y!, 0.016]} r={[Math.PI / 2, 0, 0]} c="#2a2a30" metal={0.6} rough={0.2} shadow={false} />
          <Cy s={[0.0065, 0.007]} p={[x!, y!, 0.017]} r={[Math.PI / 2, 0, 0]} c="#0b0b10" rough={0.05} shadow={false} />
        </group>
      ))}
      <Sp s={0.005} p={[0.024, 0.132, 0.015]} c="#fff7d6" glow="#fff3c0" shadow={false} />
    </Held>
  )
}

/** Small gold trophy (arm-local). */
function Trophy() {
  return (
    <Held p={[0, -0.03, 0]}>
      <Cy s={[0.035, 0.02]} p={[0, 0.01, 0]} c="#3b2a1a" />
      <Cy s={[0.01, 0.05]} p={[0, 0.045, 0]} c={GOLD} metal={0.8} rough={0.25} />
      <Co s={[0.045, 0.06]} p={[0, 0.1, 0]} r={[Math.PI, 0, 0]} c={GOLD} metal={0.8} rough={0.25} />
    </Held>
  )
}

/** Clipboard with a checklist (arm-local). */
function Clipboard() {
  return (
    <Held p={[0, -0.03, 0.02]}>
      <Bx s={[0.11, 0.15, 0.01]} p={[0, 0.06, 0]} c="#a16207" />
      <Bx s={[0.095, 0.12, 0.004]} p={[0, 0.055, 0.007]} c="#ffffff" shadow={false} />
      {[0.09, 0.06, 0.03].map((y) => (
        <Bx key={y} s={[0.06, 0.008, 0.004]} p={[0.01, y, 0.01]} c="#16a34a" shadow={false} />
      ))}
      <Bx s={[0.04, 0.015, 0.012]} p={[0, 0.135, 0.004]} c={SILVER} metal={0.8} />
    </Held>
  )
}

/** Shirt collar and placket for the office looks (torso-local). */
function Collar({ c }: { c: string }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <Bx key={s} s={[0.06, 0.035, 0.01]} p={[s * 0.035, 0.12, 0.004]} r={[0, 0, s * -0.5]} c={c} shadow={false} />
      ))}
      {[0.06, 0.0, -0.06].map((y) => (
        <Sp key={y} s={0.008} p={[0.0, y, 0.008]} c="#e5e7eb" shadow={false} />
      ))}
    </>
  )
}

function VuPhan() {
  return (
    <Chibi
      top="#0891b2"
      bottom="#1f2937"
      shoes="#f2f2f2"
      head={
        <>
          <Hair c="#17171a" y={0.04} />
          <Bx s={[0.16, 0.04, 0.08]} p={[0.02, 0.12, 0.06]} r={[0.35, 0, -0.15]} c="#17171a" rough={0.85} />
          <Glasses />
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Collar c="#0e7490" />
          <Lanyard text="VU" c="#0891b2" />
        </>
      }
      // Typing on a laptop.
      right="forward"
      rightItem={<Laptop />}
      left="forward"
    />
  )
}

function VuongPham() {
  return (
    <Chibi
      top="#65a30d"
      bottom="#27272a"
      shoes="#111111"
      head={
        <>
          <Hair c="#2a1d15" y={0.03} />
          <Spikes c="#2a1d15" list={[[-0.05, 0.13, 0.03, 0.2, 0.3, 0.08], [0.03, 0.14, 0.02, 0.2, -0.2, 0.09], [0.09, 0.12, 0, 0, -0.6, 0.08]]} />
          <Mouth smile />
        </>
      }
      chest={<Lanyard text="VG" c="#65a30d" />}
      // Raising a trophy.
      right="up"
      rightItem={<group position={[0, -0.02, 0]}><Trophy /></group>}
      left="hip"
    />
  )
}

function DacBui() {
  return (
    <Chibi
      top="#f5f5f4"
      bottom="#3f3f46"
      shoes="#3b2414"
      head={
        <>
          <Hair c="#17171a" y={0.025} />
          <Beard c="#17171a" />
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Collar c="#d6d3d1" />
          <Lanyard text="DB" c="#b45309" />
        </>
      }
      // Morning coffee.
      right="forward"
      rightItem={<Mug c="#b45309" />}
      left="down"
    />
  )
}

function TranHung() {
  return (
    <Suit
      jacket="#312e81"
      tie="#facc15"
      glasses
      hair={
        <>
          <Hair c="#17171a" y={0.035} />
          <Bx s={[0.17, 0.03, 0.09]} p={[-0.02, 0.12, 0.05]} r={[0.25, 0, 0.12]} c="#17171a" rough={0.85} />
        </>
      }
      // On a call.
      rightPose="forward"
      right={<Phone />}
      leftPose="hip"
    />
  )
}

function ThuDoan() {
  return (
    <Chibi
      top="#db2777"
      bottom="#fbcfe8"
      shoes="#f5f5f5"
      dress
      head={
        <>
          <Hair c="#2a1810" back={0.12} />
          <Bx s={[0.2, 0.05, 0.06]} p={[0, 0.1, 0.1]} r={[0.35, 0, 0]} c="#2a1810" rough={0.85} />
          <Mouth smile />
        </>
      }
      chest={<Lanyard text="TD" c="#db2777" />}
      // Checklist in hand, waving with the other.
      right="forward"
      rightItem={<Clipboard />}
      left="up"
    />
  )
}

function CuongVu() {
  return (
    <Chibi
      top="#0d9488"
      bottom="#1e293b"
      shoes="#f2f2f2"
      head={
        <>
          <Hair c="#17171a" y={0.04} />
          <Spikes c="#17171a" list={[[0, 0.14, 0.06, 0.4, 0, 0.09], [-0.06, 0.13, 0.04, 0.3, 0.4, 0.08], [0.06, 0.13, 0.04, 0.3, -0.4, 0.08]]} />
          <Glasses rim="#0f172a" />
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Bx s={[0.12, 0.05, 0.01]} p={[0, 0.03, 0]} c="#ffffff" />
          <Label text="</>" color="#0d9488" p={[0, 0.03, 0.008]} size={0.045} />
          <Lanyard text="CV" c="#0d9488" />
        </>
      }
      body={
        // Headphones around the neck.
        <group position={[0, 0.5, 0.02]}>
          <Cy s={[0.1, 0.02]} r={[Math.PI / 2, 0, 0]} c="#1f2937" />
          {[-1, 1].map((s) => (
            <Cy key={s} s={[0.035, 0.03]} p={[s * 0.1, 0, 0.02]} r={[0, 0, Math.PI / 2]} c="#0d9488" />
          ))}
        </group>
      }
      // Coffee and code.
      right="forward"
      rightItem={<Mug c="#0f172a" />}
      left="up"
    />
  )
}

function ThuThu() {
  return (
    <Chibi
      top="#fdf2f8"
      bottom="#f0abfc"
      sleeve="#fbcfe8"
      dress
      shoes="#f9a8d4"
      head={
        <>
          {/* Long glossy chestnut hair: side-swept bangs and soft waves falling past the shoulders. */}
          <Hair c="#5b2c1a" back={0.26} />
          <Bx s={[0.17, 0.045, 0.05]} p={[0.03, 0.095, 0.11]} r={[0.35, 0, -0.25]} c="#5b2c1a" rough={0.7} />
          {[-1, 1].map((s) => (
            <group key={s}>
              <Sp s={[0.045, 0.1, 0.05]} p={[s * 0.135, -0.06, 0.03]} c="#5b2c1a" rough={0.7} />
              <Sp s={[0.04, 0.07, 0.045]} p={[s * 0.125, -0.15, 0.01]} c="#6b3523" rough={0.7} />
            </group>
          ))}
          {/* Flower crown. */}
          {[-0.09, -0.045, 0, 0.045, 0.09].map((x, i) => (
            <Sp key={x} s={0.024} p={[x, 0.15 - Math.abs(x) * 0.35, 0.075 - Math.abs(x) * 0.25]} c={i % 2 ? '#f9a8d4' : '#ffffff'} rough={0.6} shadow={false} />
          ))}
          <Daisy p={[0.1, 0.11, 0.1]} r={0.02} />
          {/* Sparkling eyes with lashes, rosy cheeks and pink lips. */}
          {[-1, 1].map((s) => (
            <group key={`e${s}`}>
              <Sp s={0.008} p={[s * 0.05, 0.02, 0.152]} c="#ffffff" shadow={false} />
              <Bx s={[0.032, 0.008, 0.008]} p={[s * 0.06, 0.04, 0.142]} r={[0, 0, s * -0.3]} c={BLACK} shadow={false} />
              <Sp s={[0.026, 0.014, 0.008]} p={[s * 0.085, -0.03, 0.13]} c="#fb7185" rough={0.9} shadow={false} />
            </group>
          ))}
          <Sp s={[0.026, 0.012, 0.01]} p={[0, -0.06, 0.142]} c="#f43f5e" shadow={false} />
          {/* Pearl earrings. */}
          {[-1, 1].map((s) => (
            <Sp key={`r${s}`} s={0.012} p={[s * 0.15, -0.04, 0.02]} c="#f5f1e6" rough={0.25} shadow={false} />
          ))}
        </>
      }
      chest={
        <>
          {/* Satin bow on the blouse, pearls and the company lanyard. */}
          {[-1, 1].map((s) => (
            <Sp key={s} s={[0.035, 0.022, 0.012]} p={[s * 0.03, 0.1, 0.01]} c="#ec4899" shadow={false} />
          ))}
          <Sp s={0.012} p={[0, 0.1, 0.016]} c="#be185d" shadow={false} />
          <Pearls />
          <Lanyard text="TT" c="#d946ef" />
        </>
      }
      body={
        // Sparkles floating around her.
        <>
          {[
            [-0.25, 0.75, 0.05],
            [0.26, 0.6, 0.08],
            [-0.2, 0.35, 0.12],
            [0.22, 0.88, -0.02],
          ].map(([x, y, z]) => (
            <Sp key={`${x}${y}`} s={0.014} p={[x, y, z]} c="#fde68a" glow="#facc15" shadow={false} />
          ))}
        </>
      }
      // A big iPhone 18 Pro Max held up for a selfie in one hand, a heart wave with the other.
      right="forward"
      rightItem={<ProMax />}
      left="up"
      leftItem={
        <group position={[0, -0.02, 0.03]}>
          {[-1, 1].map((s) => (
            <Sp key={s} s={0.02} p={[s * 0.014, 0.012, 0]} c="#f43f5e" glow="#fb7185" shadow={false} />
          ))}
          <Co s={[0.03, 0.035]} p={[0, -0.012, 0]} r={[Math.PI, 0, 0]} c="#f43f5e" glow="#fb7185" shadow={false} />
        </group>
      }
    />
  )
}

/** Tran Anh Tin: a white cat with a red bell collar and the team lanyard. */
function TranAnhTin() {
  const w = '#f8fafc'
  const pink = '#f9a8d4'
  return (
    <group>
      {/* Paws, body and head. */}
      {[-1, 1].map((s) => (
        <Sp key={`f${s}`} s={[0.05, 0.03, 0.07]} p={[s * 0.07, 0.03, 0.05]} c={w} rough={0.9} />
      ))}
      <Sp s={[0.16, 0.2, 0.15]} p={[0, 0.24, 0]} c={w} rough={0.9} />
      <Sp s={[0.2, 0.17, 0.18]} p={[0, 0.56, 0.01]} c={w} rough={0.9} />
      {/* Pointed ears with pink insides. */}
      {[-1, 1].map((s) => (
        <group key={`e${s}`} position={[s * 0.11, 0.68, 0]} rotation={[0, 0, s * -0.3]}>
          <Co s={[0.06, 0.12]} p={[0, 0.05, 0]} c={w} rough={0.9} />
          <Co s={[0.035, 0.08]} p={[0, 0.04, 0.025]} c={pink} shadow={false} />
        </group>
      ))}
      {/* Green eyes with slit pupils, pink nose, "w" mouth, blush and whiskers. */}
      {[-1, 1].map((s) => (
        <group key={`x${s}`}>
          <Sp s={[0.032, 0.038, 0.014]} p={[s * 0.07, 0.59, 0.168]} c="#34d399" shadow={false} />
          <Bx s={[0.008, 0.032, 0.01]} p={[s * 0.07, 0.59, 0.18]} c={BLACK} shadow={false} />
          <Sp s={0.007} p={[s * 0.062, 0.602, 0.184]} c="#ffffff" shadow={false} />
          <Bx s={[0.026, 0.006, 0.008]} p={[s * 0.013, 0.512, 0.176]} r={[0, 0, s * 0.5]} c="#9f5a6b" shadow={false} />
          <Sp s={[0.026, 0.014, 0.008]} p={[s * 0.12, 0.53, 0.15]} c={pink} rough={0.9} shadow={false} />
          {[-0.15, 0, 0.15].map((t) => (
            <Bx key={t} s={[0.11, 0.004, 0.004]} p={[s * 0.15, 0.53 + t * 0.1, 0.14]} r={[0, 0, s * t]} c="#cbd5e1" shadow={false} />
          ))}
        </group>
      ))}
      <Sp s={[0.02, 0.013, 0.01]} p={[0, 0.535, 0.18]} c="#f472b6" shadow={false} />
      {/* Front legs, red collar with a gold bell and the company lanyard. */}
      {[-1, 1].map((s) => (
        <Sp key={`a${s}`} s={[0.035, 0.06, 0.035]} p={[s * 0.15, 0.26, 0.05]} c={w} rough={0.9} />
      ))}
      <Cy s={[0.11, 0.025]} p={[0, 0.41, 0]} c="#dc2626" />
      <Sp s={0.024} p={[0, 0.385, 0.115]} c={GOLD} rough={0.3} metal={0.6} />
      <group position={[0, 0.33, 0.14]}>
        <Lanyard text="TAT" c="#64748b" />
      </group>
      {/* Tail curling up behind. */}
      <Cy s={[0.026, 0.16]} p={[0.05, 0.16, -0.17]} r={[-0.9, 0, -0.3]} c={w} rough={0.9} />
      <Cy s={[0.024, 0.18]} p={[0.11, 0.3, -0.22]} r={[0, 0, -0.25]} c={w} rough={0.9} />
      <Sp s={0.03} p={[0.13, 0.4, -0.22]} c={w} rough={0.9} />
    </group>
  )
}

// --- anime, manga, games and heroes (second roster) ---------------------------------------------

/** Pair of eyebrows (head-local); tilt > 0 slants them angrily inwards. */
function Brows({ c = BLACK, y = 0.06, tilt = 0, w = 0.05, t = 0.012 }: { c?: string; y?: number; tilt?: number; w?: number; t?: number }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <Bx key={s} s={[w, t, 0.01]} p={[s * 0.058, y, 0.142]} r={[0, 0, s * -tilt]} c={c} shadow={false} />
      ))}
    </>
  )
}

function Goku() {
  const hair = '#17171a'
  return (
    <Chibi
      top="#f28a0f"
      bottom="#f28a0f"
      shoes="#1d4ed8"
      sleeve="#2563eb"
      hand="#f1c7a1"
      head={
        <>
          <Hair c={hair} />
          <Spikes
            c={hair}
            list={[
              [0, 0.13, 0.02, 0.3, 0, 0.16],
              [-0.07, 0.12, 0.03, 0.2, 0.45, 0.15],
              [0.07, 0.12, 0.03, 0.2, -0.45, 0.15],
              [-0.12, 0.07, 0.02, 0, 0.95, 0.13],
              [0.12, 0.07, 0.02, 0, -0.95, 0.13],
              [0, 0.1, -0.08, -0.5, 0, 0.14],
            ]}
          />
          <Brows tilt={0.3} />
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Bx s={[0.28, 0.05, 0.01]} p={[0, -0.09, 0]} c="#2563eb" />
          <Bx s={[0.07, 0.06, 0.012]} p={[0.07, 0.07, 0]} c="#ffffff" />
        </>
      }
      // Kamehameha: both hands forward around a glowing blue ball.
      left="forward"
      right="forward"
      rightItem={<EnergyBall c="#4cc9f0" r={0.085} />}
    />
  )
}

function Luffy() {
  return (
    <Chibi
      top="#d91e2a"
      bottom="#2f5fb3"
      shorts="#e8d9a8"
      socks="#f1c7a1"
      shoes="#8a5a2b"
      sleeve="#f1c7a1"
      left="wide"
      right="up"
      head={
        <>
          <Hair c={BLACK} />
          {/* Straw hat with a red band. */}
          <Cy s={[0.24, 0.012]} p={[0, 0.07, 0]} c="#f0cd6a" rough={0.9} />
          <Sp s={[0.15, 0.1, 0.15]} p={[0, 0.1, 0]} c="#f0cd6a" rough={0.9} />
          <Cy s={[0.152, 0.03]} p={[0, 0.085, 0]} c="#d91e2a" />
          {/* Scar under the left eye and a huge grin. */}
          <Bx s={[0.03, 0.006, 0.006]} p={[-0.055, -0.025, 0.144]} c="#8a3a2f" shadow={false} />
          <Bx s={[0.006, 0.026, 0.006]} p={[-0.055, -0.025, 0.144]} c="#8a3a2f" shadow={false} />
          <Mouth smile />
        </>
      }
      chest={
        <>
          <Bx s={[0.07, 0.24, 0.012]} p={[0, 0, 0]} c="#f1c7a1" />
          <Bx s={[0.28, 0.035, 0.012]} p={[0, -0.1, 0]} c="#f2b705" />
        </>
      }
    />
  )
}

function Conan() {
  return (
    <Chibi
      top="#1d4ed8"
      bottom="#1d4ed8"
      shorts="#1d4ed8"
      socks="#f4f4f4"
      shoes="#c1121f"
      sleeve="#1d4ed8"
      right="up"
      head={
        <>
          <Hair c="#3b2412" />
          <Spikes c="#3b2412" list={[[0.02, 0.14, 0.05, 0.6, 0, 0.09]]} />
          <Glasses rim="#17171a" y={0.01} />
        </>
      }
      chest={
        <>
          <Bx s={[0.12, 0.2, 0.012]} p={[0, 0.0, 0]} c="#f4f4f4" />
          {/* Red bow tie. */}
          <Co s={[0.03, 0.05]} p={[-0.035, 0.12, 0.012]} r={[0, 0, Math.PI / 2]} c="#d91e2a" />
          <Co s={[0.03, 0.05]} p={[0.035, 0.12, 0.012]} r={[0, 0, -Math.PI / 2]} c="#d91e2a" />
          <Sp s={0.016} p={[0, 0.12, 0.014]} c="#a50f1b" />
        </>
      }
    />
  )
}

function Shinchan() {
  return (
    <Chibi
      top="#e5252a"
      bottom="#f6d02f"
      shorts="#f6d02f"
      socks="#f1c7a1"
      shoes="#f4f4f4"
      sleeve="#e5252a"
      left="hip"
      right="hip"
      head={
        <>
          <Hair c={BLACK} y={0.04} />
          <Brows tilt={0} y={0.07} w={0.06} t={0.024} />
          {/* Cheeky open grin. */}
          <Sp s={[0.05, 0.03, 0.012]} p={[0, -0.06, 0.138]} c="#7a1f1f" shadow={false} />
          <Sp s={[0.012, 0.012, 0.01]} p={[-0.1, -0.03, 0.115]} c="#f08a8a" shadow={false} />
          <Sp s={[0.012, 0.012, 0.01]} p={[0.1, -0.03, 0.115]} c="#f08a8a" shadow={false} />
        </>
      }
    />
  )
}

function Tanjiro() {
  const checks: Array<[number, number, string]> = []
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) checks.push([i, j, (i + j) % 2 === 0 ? '#16803c' : '#17171a'])
  return (
    <Chibi
      top="#1b1b22"
      bottom="#1b1b22"
      shoes="#f1ead2"
      sleeve="#16803c"
      right="forward"
      head={
        <>
          <Hair c="#6b1d2b" />
          <Spikes c="#6b1d2b" list={[[0, 0.14, 0.02, 0.2, 0, 0.07], [-0.09, 0.12, 0.02, 0, 0.5, 0.07], [0.09, 0.12, 0.02, 0, -0.5, 0.07]]} />
          <Irises c="#b3261e" />
          {/* Scar on the forehead and hanafuda earrings. */}
          <Bx s={[0.045, 0.02, 0.006]} p={[-0.05, 0.075, 0.143]} r={[0, 0, 0.5]} c="#a4161a" shadow={false} />
          <Bx s={[0.014, 0.04, 0.01]} p={[-0.15, -0.06, 0]} c="#f4f4f4" />
          <Bx s={[0.014, 0.04, 0.01]} p={[0.15, -0.06, 0]} c="#f4f4f4" />
          <Mouth />
        </>
      }
      chest={
        <>
          {/* Checkered haori panels on both sides of the chest. */}
          {checks.map(([i, j, c]) => (
            <group key={`${i}${j}`}>
              <Bx s={[0.035, 0.05, 0.012]} p={[-0.1 + i * 0.0 - 0.0 + (i - 1.5) * 0.0, 0, 0]} c="#1b1b22" shadow={false} />
              <Bx s={[0.03, 0.045, 0.014]} p={[(i - 1.5) * 0.034 - (i < 2 ? 0.05 : -0.05), (1.5 - j) * 0.05, 0]} c={c} shadow={false} />
            </group>
          ))}
        </>
      }
      // Black Nichirin blade held ahead; a wooden-box strap would hide the build, so skip it.
      rightItem={
        <Held>
          <Bx s={[0.014, 0.34, 0.03]} p={[0, 0.12, 0]} c="#2a2a30" metal={0.6} rough={0.3} />
          <Bx s={[0.05, 0.012, 0.05]} p={[0, -0.04, 0]} c={GOLD} />
        </Held>
      }
    />
  )
}

function Gojo() {
  const hair = '#f3f6fa'
  return (
    <Chibi
      top="#1d2a4a"
      bottom="#1d2a4a"
      shoes="#17171a"
      sleeve="#1d2a4a"
      eyes={false}
      right="forward"
      head={
        <>
          <Hair c={hair} />
          <Spikes
            c={hair}
            list={[
              [0, 0.14, 0.04, 0.2, 0, 0.12],
              [-0.07, 0.13, 0.03, 0.1, 0.4, 0.12],
              [0.07, 0.13, 0.03, 0.1, -0.4, 0.12],
              [-0.12, 0.08, 0.02, 0, 0.9, 0.1],
              [0.12, 0.08, 0.02, 0, -0.9, 0.1],
            ]}
          />
          {/* Black blindfold across the eyes. */}
          <Cy s={[0.153, 0.05]} p={[0, 0.01, 0]} c={BLACK} />
          <Mouth smile />
        </>
      }
      chest={<Bx s={[0.04, 0.27, 0.012]} p={[0, 0, 0]} c="#2e3d66" />}
      // Hollow Purple.
      rightItem={<EnergyBall c="#8b5cf6" core="#f0abfc" r={0.075} />}
    />
  )
}

function Pikachu() {
  const y = '#f8d517'
  return (
    <group>
      {/* Feet, belly and head. */}
      <Sp s={[0.05, 0.03, 0.07]} p={[-0.08, 0.03, 0.04]} c={y} />
      <Sp s={[0.05, 0.03, 0.07]} p={[0.08, 0.03, 0.04]} c={y} />
      <Sp s={[0.17, 0.2, 0.15]} p={[0, 0.24, 0]} c={y} />
      <Sp s={[0.2, 0.17, 0.18]} p={[0, 0.56, 0.01]} c={y} />
      {/* Long ears with black tips. */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.1, 0.7, 0]} rotation={[0, 0, s * -0.3]}>
          <Co s={[0.05, 0.26]} p={[0, 0.13, 0]} c={y} />
          <Co s={[0.037, 0.09]} p={[0, 0.215, 0]} c={BLACK} />
        </group>
      ))}
      {/* Face. */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <Sp s={[0.026, 0.032, 0.014]} p={[s * 0.07, 0.6, 0.18]} c={BLACK} shadow={false} />
          <Sp s={0.008} p={[s * 0.066, 0.612, 0.192]} c="#ffffff" shadow={false} />
          <Sp s={[0.035, 0.035, 0.015]} p={[s * 0.14, 0.52, 0.15]} c="#e63946" glow="#e63946" shadow={false} />
        </group>
      ))}
      <Sp s={0.012} p={[0, 0.56, 0.195]} c={BLACK} shadow={false} />
      <Bx s={[0.04, 0.008, 0.01]} p={[0, 0.51, 0.188]} c="#7a1f1f" shadow={false} />
      {/* Arms and brown back stripes. */}
      <Sp s={0.035} p={[-0.17, 0.27, 0.04]} c={y} />
      <Sp s={0.035} p={[0.17, 0.27, 0.04]} c={y} />
      <Bx s={[0.2, 0.025, 0.02]} p={[0, 0.34, -0.14]} c="#8a5a2b" />
      <Bx s={[0.2, 0.025, 0.02]} p={[0, 0.26, -0.14]} c="#8a5a2b" />
      {/* Zigzag lightning tail. */}
      <Bx s={[0.03, 0.18, 0.03]} p={[0, 0.2, -0.19]} r={[0.2, 0, 0]} c="#8a5a2b" />
      <Bx s={[0.03, 0.16, 0.03]} p={[0.07, 0.36, -0.2]} r={[0, 0, -0.9]} c={y} />
      <Bx s={[0.03, 0.14, 0.03]} p={[-0.02, 0.46, -0.2]} r={[0, 0, 0.9]} c={y} />
      <Bx s={[0.03, 0.14, 0.03]} p={[0.08, 0.58, -0.2]} r={[0, 0, -0.9]} c={y} />
      <Sp s={[0.06, 0.03, 0.03]} p={[0, 0.7, 0.18]} c="#fff59a" glow="#facc15" shadow={false} />
    </group>
  )
}

function Elsa() {
  const ice = '#9bdcf7'
  return (
    <Chibi
      top="#6cc6ee"
      bottom={ice}
      dress
      shoes="#bfeaff"
      sleeve="#bfeaff"
      left="wide"
      right="forward"
      head={
        <>
          <Hair c="#f4f1e6" back={0.12} />
          {/* Side braid over the shoulder and a tiny ice crown. */}
          <Sp s={[0.035, 0.035, 0.035]} p={[-0.12, -0.08, 0.04]} c="#f4f1e6" />
          <Sp s={[0.03, 0.03, 0.03]} p={[-0.13, -0.14, 0.05]} c="#f4f1e6" />
          <Sp s={[0.026, 0.026, 0.026]} p={[-0.135, -0.19, 0.06]} c="#f4f1e6" />
          <Co s={[0.018, 0.06]} p={[0, 0.17, 0.05]} c="#bff3ff" glow="#7be0ff" />
          <Co s={[0.014, 0.04]} p={[-0.05, 0.16, 0.04]} c="#bff3ff" glow="#7be0ff" />
          <Co s={[0.014, 0.04]} p={[0.05, 0.16, 0.04]} c="#bff3ff" glow="#7be0ff" />
          <Mouth smile />
        </>
      }
      body={<Cape c="#c8ecfb" len={0.5} w={0.34} />}
      rightItem={<EnergyBall c="#bff3ff" core="#ffffff" r={0.065} />}
      chest={<Co s={[0.03, 0.06]} p={[0, 0.02, 0]} r={[Math.PI / 2, 0, 0]} c="#ffffff" glow="#bff3ff" />}
    />
  )
}

function Hulk() {
  const g = '#4aa83a'
  return (
    <group scale={[1.28, 1.02, 1.2]}>
      <Chibi
        skin={g}
        top={g}
        bottom="#6b3f9a"
        shorts="#6b3f9a"
        socks={g}
        shoes={g}
        sleeve={g}
        left="wide"
        right="wide"
        head={
          <>
            <Hair c="#1f2a18" y={0.05} />
            <Brows c="#1f2a18" tilt={0.5} y={0.05} w={0.06} t={0.02} />
            <Bx s={[0.07, 0.012, 0.01]} p={[0, -0.06, 0.14]} c="#2a1a1a" shadow={false} />
            <Bx s={[0.05, 0.01, 0.01]} p={[0, -0.05, 0.142]} c="#ffffff" shadow={false} />
          </>
        }
        chest={
          <>
            <Bx s={[0.1, 0.012, 0.01]} p={[-0.06, 0.04, 0]} c="#3f8a30" shadow={false} />
            <Bx s={[0.1, 0.012, 0.01]} p={[0.06, 0.04, 0]} c="#3f8a30" shadow={false} />
          </>
        }
      />
    </group>
  )
}

function BlackPanther() {
  return (
    <Chibi
      skin="#1a1a20"
      top="#1a1a20"
      bottom="#1a1a20"
      shoes="#0f0f12"
      sleeve="#1a1a20"
      hand="#2a2a33"
      eyes={false}
      right="forward"
      head={
        <>
          <Sp s={[0.158, 0.156, 0.158]} p={[0, 0.005, 0]} c="#1a1a20" metal={0.4} rough={0.4} />
          <Co s={[0.04, 0.09]} p={[-0.09, 0.14, 0]} r={[0, 0, 0.2]} c="#1a1a20" />
          <Co s={[0.04, 0.09]} p={[0.09, 0.14, 0]} r={[0, 0, -0.2]} c="#1a1a20" />
          {/* White eye slits. */}
          <Bx s={[0.05, 0.016, 0.01]} p={[-0.055, 0.02, 0.148]} r={[0, 0, 0.25]} c="#ffffff" glow="#ffffff" shadow={false} />
          <Bx s={[0.05, 0.016, 0.01]} p={[0.055, 0.02, 0.148]} r={[0, 0, -0.25]} c="#ffffff" glow="#ffffff" shadow={false} />
        </>
      }
      chest={
        <>
          {/* Silver Vibranium necklace. */}
          <Bx s={[0.2, 0.014, 0.012]} p={[0, 0.11, 0]} c={SILVER} metal={0.8} rough={0.25} />
          <Bx s={[0.014, 0.1, 0.012]} p={[-0.07, 0.07, 0]} r={[0, 0, 0.5]} c={SILVER} metal={0.8} rough={0.25} />
          <Bx s={[0.014, 0.1, 0.012]} p={[0.07, 0.07, 0]} r={[0, 0, -0.5]} c={SILVER} metal={0.8} rough={0.25} />
          <Sp s={0.025} p={[0, 0.0, 0.004]} c="#a78bfa" glow="#a78bfa" />
        </>
      }
      rightItem={<EnergyBall c="#a78bfa" core="#ede9fe" r={0.05} />}
    />
  )
}

function Joker() {
  return (
    <Chibi
      skin="#f1efe6"
      top="#e08a1e"
      bottom="#6d28d9"
      shoes="#2a1a3a"
      sleeve="#7c3aed"
      hand="#f1efe6"
      left="hip"
      right="forward"
      head={
        <>
          <Hair c="#3fae49" y={0.045} />
          <Spikes c="#3fae49" list={[[0, 0.14, 0.02, 0.3, 0, 0.07], [-0.08, 0.12, 0.02, 0, 0.5, 0.07], [0.08, 0.12, 0.02, 0, -0.5, 0.07]]} />
          {/* Dark eye makeup and a wide red smile scar. */}
          {[-1, 1].map((s) => (
            <Sp key={s} s={[0.03, 0.034, 0.01]} p={[s * 0.055, 0.01, 0.138]} c="#2b2f6b" shadow={false} />
          ))}
          <Sp s={[0.08, 0.03, 0.012]} p={[0, -0.05, 0.138]} c="#d91e2a" shadow={false} />
          <Bx s={[0.05, 0.01, 0.01]} p={[0, -0.045, 0.148]} c="#ffffff" shadow={false} />
        </>
      }
      chest={
        <>
          <Bx s={[0.1, 0.27, 0.012]} p={[0, 0, 0]} c="#3fae49" />
          <Bx s={[0.03, 0.06, 0.014]} p={[0, 0.1, 0.004]} c="#d91e2a" />
        </>
      }
      rightItem={
        <Held>
          {/* Joker playing card. */}
          <Bx s={[0.07, 0.1, 0.006]} p={[0, 0.06, 0]} c="#ffffff" />
          <Sp s={0.016} p={[0, 0.06, 0.005]} c="#d91e2a" shadow={false} />
        </Held>
      }
    />
  )
}

function Deadpool() {
  return (
    <Chibi
      skin="#c4161c"
      top="#c4161c"
      bottom="#c4161c"
      shoes="#17171a"
      sleeve="#c4161c"
      hand="#17171a"
      eyes={false}
      left="hip"
      right="hip"
      head={
        <>
          <Sp s={[0.158, 0.156, 0.158]} p={[0, 0.005, 0]} c="#c4161c" />
          {/* Black-and-white eye patches. */}
          {[-1, 1].map((s) => (
            <Sp key={s} s={[0.045, 0.06, 0.016]} p={[s * 0.06, 0.02, 0.138]} r={[0, 0, s * -0.4]} c="#17171a" shadow={false} />
          ))}
          {[-1, 1].map((s) => (
            <Sp key={`w${s}`} s={[0.032, 0.042, 0.012]} p={[s * 0.06, 0.02, 0.15]} r={[0, 0, s * -0.4]} c="#ffffff" shadow={false} />
          ))}
        </>
      }
      chest={
        <>
          <Bx s={[0.28, 0.05, 0.012]} p={[0, -0.09, 0]} c="#17171a" />
          <Bx s={[0.05, 0.05, 0.014]} p={[0, -0.09, 0.002]} c="#9aa3ad" metal={0.6} />
          <Bx s={[0.02, 0.27, 0.012]} p={[-0.1, 0, 0]} c="#17171a" />
          <Bx s={[0.02, 0.27, 0.012]} p={[0.1, 0, 0]} c="#17171a" />
        </>
      }
      // Two katanas crossed on the back.
      body={
        <>
          <Bx s={[0.025, 0.5, 0.025]} p={[0, 0.4, -0.12]} r={[0, 0, 0.6]} c="#2a2a30" metal={0.5} />
          <Bx s={[0.025, 0.5, 0.025]} p={[0, 0.4, -0.13]} r={[0, 0, -0.6]} c="#2a2a30" metal={0.5} />
          <Bx s={[0.04, 0.1, 0.035]} p={[0.15, 0.62, -0.125]} r={[0, 0, 0.6]} c={SILVER} metal={0.8} />
          <Bx s={[0.04, 0.1, 0.035]} p={[-0.15, 0.62, -0.135]} r={[0, 0, -0.6]} c={SILVER} metal={0.8} />
        </>
      }
    />
  )
}

function ThanhGiong() {
  return (
    <Chibi
      top="#9a6b2f"
      bottom="#b3141c"
      shorts="#b3141c"
      socks="#f1c7a1"
      shoes="#5c3a1a"
      sleeve="#f1c7a1"
      hand="#f1c7a1"
      left="hip"
      right="up"
      head={
        <>
          <Hair c={BLACK} />
          {/* Iron helmet with a red plume. */}
          <Sp s={[0.16, 0.1, 0.16]} p={[0, 0.07, 0]} c="#6b7480" metal={0.8} rough={0.35} />
          <Cy s={[0.162, 0.02]} p={[0, 0.05, 0]} c="#4a525c" metal={0.8} rough={0.35} />
          <Co s={[0.025, 0.12]} p={[0, 0.17, 0]} c="#d91e2a" />
          <Mouth smile />
        </>
      }
      chest={
        <>
          {/* Bronze armour plates with a gold boss. */}
          <Bx s={[0.3, 0.2, 0.02]} p={[0, 0.03, 0]} c="#8b9099" metal={0.8} rough={0.35} />
          <Cy s={[0.04, 0.014]} p={[0, 0.05, 0.012]} r={[Math.PI / 2, 0, 0]} c={GOLD} metal={0.6} />
          <Bx s={[0.28, 0.02, 0.016]} p={[0, -0.06, 0]} c={GOLD} metal={0.6} />
        </>
      }
      // A bamboo stalk uprooted and raised as a weapon.
      rightItem={
        <>
          <Cy s={[0.022, 0.5]} p={[0, -0.2, 0]} c="#6aa84f" />
          {[-0.05, -0.17, -0.3].map((y) => (
            <Cy key={y} s={[0.027, 0.012]} p={[0, y, 0]} c="#3f7a2d" />
          ))}
          <Co s={[0.03, 0.08]} p={[0.0, -0.46, 0]} r={[Math.PI, 0, 0]} c="#6aa84f" />
        </>
      }
    />
  )
}

function Wukong() {
  const fur = '#d9a441'
  return (
    <Chibi
      skin="#e9b872"
      top="#c7861e"
      bottom="#e08a1e"
      shorts="#e08a1e"
      socks="#e9b872"
      shoes="#7a3d12"
      sleeve="#d91e2a"
      hand="#e9b872"
      right="wide"
      head={
        <>
          <Hair c="#8a5a2b" />
          <Spikes c={fur} list={[[0, 0.14, 0, 0, 0, 0.06], [-0.1, 0.1, 0, 0, 0.7, 0.06], [0.1, 0.1, 0, 0, -0.7, 0.06]]} />
          {/* Golden circlet with two long pheasant feathers. */}
          <Cy s={[0.158, 0.035]} p={[0, 0.07, 0]} c={GOLD} metal={0.7} rough={0.3} />
          {[-1, 1].map((s) => (
            <Bx key={s} s={[0.012, 0.26, 0.006]} p={[s * 0.06, 0.2, -0.02]} r={[0, 0, s * -0.25]} c="#d91e2a" shadow={false} />
          ))}
          <Mouth smile />
        </>
      }
      chest={<Bx s={[0.28, 0.14, 0.014]} p={[0, 0.03, 0]} c={GOLD} metal={0.6} rough={0.35} />}
      // Ruyi Jingu Bang: red staff with gold caps, planted upright beside him.
      rightItem={
        <group position={[0.02, 0.04, 0.02]}>
          <Cy s={[0.022, 0.8]} p={[0, 0.2, 0]} c="#c1121f" />
          <Cy s={[0.03, 0.06]} p={[0, 0.6, 0]} c={GOLD} metal={0.6} />
          <Cy s={[0.03, 0.06]} p={[0, -0.2, 0]} c={GOLD} metal={0.6} />
        </group>
      }
      // Monkey tail.
      body={<Cy s={[0.016, 0.22]} p={[0, 0.2, -0.17]} r={[-0.9, 0, 0]} c="#8a5a2b" />}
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
  jennie: Jennie,
  jisoo: Jisoo,
  vuphan: VuPhan,
  vuongpham: VuongPham,
  dacbui: DacBui,
  tranhung: TranHung,
  thudoan: ThuDoan,
  cuongvu: CuongVu,
  thuthu: ThuThu,
  trananhtin: TranAnhTin,
  goku: Goku,
  luffy: Luffy,
  conan: Conan,
  shinchan: Shinchan,
  tanjiro: Tanjiro,
  gojo: Gojo,
  pikachu: Pikachu,
  elsa: Elsa,
  hulk: Hulk,
  blackpanther: BlackPanther,
  joker: Joker,
  deadpool: Deadpool,
  thanhgiong: ThanhGiong,
  wukong: Wukong,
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
  // Figures are static, so each look is merged into a few meshes (see ./bake).
  return (
    <group scale={scale}>
      <Baked cacheKey={`${id ?? ''}|${color}`}>
        {/* base in the stable's look: lacquered seat-colour plinth with a field-tinted top */}
        <Cy s={[0.38, 0.02]} p={[0, 0.01, 0]} c="#2b2418" rough={0.8} shadow={false} />
        <Cy s={[0.36, 0.09]} p={[0, 0.065, 0]} c={color} rough={0.35} coat={0.7} />
        <Cy s={[0.29, 0.012]} p={[0, 0.112, 0]} c={mix(color, '#f3ead6', 0.55)} rough={0.5} shadow={false} />
        <group position={[0, 0.118, 0]}>
          <Model color={color} />
        </group>
      </Baked>
    </group>
  )
}
