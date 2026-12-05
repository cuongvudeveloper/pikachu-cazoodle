// 3D Cờ tỷ phú table (three.js via react-three-fiber). Lazily loaded through `LazyBoard3D` in
// ./Match.tsx so three.js stays out of the main bundle.
//
// It is dressed like the Ludo table: the same sky, fog, lights and dust (../ludo/three/Scenery),
// the wooden frame with its brass inlay, the room's chosen backdrop (../ludo/three/Backdrops), the
// thrown dice (../ludo/three/Dice3D) and each player's character figure (../ludo/three/Figures) as
// the token. The playing surface is a canvas texture drawn from the public state; houses, hotels,
// the card piles and the drawn card are real meshes. Tokens hop square by square along the
// positions `spots` gives (./playback useTokenWalk) and fly when sent to jail.
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Component, memo, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import { ACESFilmicToneMapping, AdditiveBlending, CanvasTexture, DoubleSide, PCFShadowMap, SRGBColorSpace, Vector3, type Group } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { BOARD, GROUP_COLORS, isBuyable } from '../../../shared/games/typhu/board'
import { DECK_NAMES } from '../../../shared/games/typhu/cards'
import { TYPHU_HOTEL, type DeckId, type TyphuDeed, type TyphuState } from '../../../shared/games/typhu/types'
import type { SceneTheme } from '../ludo/scenes'
import { Backdrop } from '../ludo/three/Backdrops'
import { Die3D } from '../ludo/three/Dice3D'
import { CharacterFigure } from '../ludo/three/Figures'
import { Bx, Co, isLowPower } from '../ludo/three/parts'
import { AdaptiveQuality, canvasDpr, shadowSize } from '../ludo/three/perf'
import { Atmosphere, BRASS, Dust, Lights, glowTexture, sceneryMaterials } from '../ludo/three/Scenery'
import { cardText, cellOf, money, rentTag, sideOf, squareIcon, textOn, type PlayerInfo } from './model'
import type { ShownSpot } from './playback'

export interface Board3DProps {
  theme: SceneTheme
  state: TyphuState
  infos: PlayerInfo[]
  /** Displayed square per player while tokens walk. */
  spots: Record<string, ShownSpot>
  selected: number | null
  onSelect: (square: number) => void
  reducedMotion: boolean
  /** Number of throws seen; each increment throws the dice onto the board. */
  spins: number
  /** Number of cards seen; each increment flips the newest card over. */
  cards: number
}

const SIZE = 12
const HALF = SIZE / 2
const CELL = SIZE / 11
const TOP = 0.32
const noRaycast = () => null

function cellCenter(square: number): { x: number; z: number } {
  const { row, col } = cellOf(square)
  return { x: (col + 0.5) * CELL - HALF, z: (row + 0.5) * CELL - HALF }
}

/** Unit vector from a square towards the board centre (its colour band side). */
function inward(square: number): { x: number; z: number } {
  switch (sideOf(square)) {
    case 'bottom':
      return { x: 0, z: -1 }
    case 'top':
      return { x: 0, z: 1 }
    case 'left':
      return { x: 1, z: 0 }
    case 'right':
      return { x: -1, z: 0 }
    default:
      return { x: 0, z: 0 }
  }
}

// --- board texture ---------------------------------------------------------------------------

const TEX = 2048
const PX = TEX / 11

function wrapLines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []
  for (const w of text.split(' ')) {
    const last = lines[lines.length - 1]
    if (last && ctx.measureText(`${last} ${w}`).width < width) lines[lines.length - 1] = `${last} ${w}`
    else lines.push(w)
  }
  return lines
}

/** Largest font (31px down to 16px) at which `text` wraps into lines that fit `width` x `height`. */
function fitName(ctx: CanvasRenderingContext2D, text: string, width: number, height: number): { lines: string[]; size: number } {
  let fit = { lines: [text], size: 16 }
  for (let size = 31; size >= 16; size--) {
    ctx.font = `bold ${size}px system-ui, sans-serif`
    const lines = wrapLines(ctx, text, width)
    fit = { lines, size }
    if (lines.length * size * 1.05 <= height && lines.every((l) => ctx.measureText(l).width <= width)) break
  }
  return fit
}

const TINTS: Partial<Record<string, [string, string]>> = {
  chance: ['#fff4e3', '#fbd9ad'],
  chest: ['#eef5ff', '#c9dcfb'],
  tax: ['#fff1ee', '#f3d3cc'],
  station: ['#f6f4ef', '#ddd8cc'],
  utility: ['#f3fbf4', '#d5ecd9'],
}
const EMOJI_FONT = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

/** Text with a light halo, so it stays readable over pictures and tints. */
function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number): void {
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineWidth = 7
  ctx.strokeStyle = 'rgba(255,250,240,0.95)'
  ctx.strokeText(text, x, y, maxWidth)
  ctx.restore()
  ctx.fillText(text, x, y, maxWidth)
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** The four corners: Xuất phát, Nhà tù, Bãi đỗ xe and Vào tù, each with its own artwork. */
function drawCorner(ctx: CanvasRenderingContext2D, square: number, x: number, y: number): void {
  const cx = x + PX / 2
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (square === 10) {
    const bg = ctx.createLinearGradient(x, y, x + PX, y + PX)
    bg.addColorStop(0, '#ffe2b8')
    bg.addColorStop(1, '#f7b267')
    ctx.fillStyle = bg
    ctx.fillRect(x + 3, y + 3, PX - 6, PX - 6)
    // the cell sits in the corner nearest the board centre, behind bars
    const s = PX * 0.64
    const cx0 = x + PX - 3 - s
    const cy0 = y + 3
    ctx.fillStyle = '#f08a24'
    ctx.fillRect(cx0, cy0, s, s)
    ctx.fillStyle = 'rgba(40,26,14,0.85)'
    for (let i = 1; i < 6; i++) ctx.fillRect(cx0 + (s / 6) * i - 4, cy0, 8, s)
    ctx.strokeStyle = '#3d2a1a'
    ctx.lineWidth = 6
    ctx.strokeRect(cx0, cy0, s, s)
    ctx.fillStyle = '#fff6e0'
    roundRect(ctx, cx0 + s * 0.12, cy0 + s * 0.36, s * 0.76, s * 0.28, 8)
    ctx.fill()
    ctx.fillStyle = '#3d2a1a'
    ctx.font = 'bold 30px system-ui, sans-serif'
    ctx.fillText('NHÀ TÙ', cx0 + s / 2, cy0 + s / 2, s * 0.7)
    ctx.fillStyle = '#5a3410'
    ctx.font = 'bold 24px system-ui, sans-serif'
    ctx.fillText('Thăm tù', x + PX * 0.32, y + PX * 0.86)
    return
  }
  const [from, to, title, color, sub, icon] =
    square === 0
      ? ['#fff6e0', '#f6d9a6', 'XUẤT PHÁT', '#c0392b', `Nhận ${money(200)}`, '⬅️']
      : square === 20
        ? ['#ffffff', '#f3d9d6', 'BÃI ĐỖ XE', '#c0392b', 'Nghỉ chân', '🚗']
        : ['#ffffff', '#cfe0fb', 'VÀO TÙ', '#1f4fa0', 'Đi thẳng vào tù', '👮']
  const bg = ctx.createRadialGradient(cx, y + PX * 0.4, PX * 0.05, cx, y + PX / 2, PX * 0.75)
  bg.addColorStop(0, from)
  bg.addColorStop(1, to)
  ctx.fillStyle = bg
  ctx.fillRect(x + 3, y + 3, PX - 6, PX - 6)
  ctx.font = `76px ${EMOJI_FONT}`
  ctx.fillText(icon, cx, y + PX * 0.36)
  ctx.fillStyle = color
  ctx.font = 'bold 34px system-ui, sans-serif'
  haloText(ctx, title, cx, y + PX * 0.68, PX - 16)
  ctx.fillStyle = '#4a3a2a'
  ctx.font = 'bold 22px system-ui, sans-serif'
  ctx.fillText(sub, cx, y + PX * 0.86, PX - 16)
}

/** One square of the playing surface: background, colour band, picture, name, price or the owner's rent. */
function drawSquare(ctx: CanvasRenderingContext2D, square: number, deed: TyphuDeed | null, rent: string | null, colorOf: (owner: string) => string): void {
  const sq = BOARD[square]
  const { row, col } = cellOf(square)
  const x = col * PX
  const y = row * PX
  const side = sideOf(square)
  if (side === 'corner') {
    drawCorner(ctx, square, x, y)
  } else {
    const [c0, c1] = TINTS[sq.kind] ?? ['#fffaf0', '#f1e8cf']
    const paper = ctx.createLinearGradient(x, y, x + PX, y + PX)
    paper.addColorStop(0, c0)
    paper.addColorStop(1, c1)
    ctx.fillStyle = paper
    ctx.fillRect(x + 3, y + 3, PX - 6, PX - 6)
    // inner area left after the colour band (lots only)
    let ix = x + 3
    let iy = y + 3
    let iw = PX - 6
    let ih = PX - 6
    if (sq.kind === 'lot') {
      const band = PX * 0.24
      let bx = ix
      let by = iy
      let bw = iw
      let bh = ih
      if (side === 'bottom') [bh, iy, ih] = [band, iy + band, ih - band]
      if (side === 'top') [by, bh, ih] = [y + PX - 3 - band, band, ih - band]
      if (side === 'left') [bx, bw, iw] = [x + PX - 3 - band, band, iw - band]
      if (side === 'right') [bw, ix, iw] = [band, ix + band, iw - band]
      ctx.fillStyle = GROUP_COLORS[sq.group]
      ctx.fillRect(bx, by, bw, bh)
      const gloss = ctx.createLinearGradient(bx, by, bx + (side === 'left' || side === 'right' ? bw : 0), by + (side === 'top' || side === 'bottom' ? bh : 0))
      gloss.addColorStop(0, 'rgba(255,255,255,0.35)')
      gloss.addColorStop(0.6, 'rgba(255,255,255,0)')
      gloss.addColorStop(1, 'rgba(0,0,0,0.12)')
      ctx.fillStyle = gloss
      ctx.fillRect(bx, by, bw, bh)
    }
    const cx = ix + iw / 2
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const icon = squareIcon(square)
    const price = isBuyable(sq) && !deed?.owner ? money(sq.price) : sq.kind === 'tax' ? money(sq.amount) : null
    // owner rent replaces the price while the square is owned
    const pill = rent ?? price
    if (icon) {
      ctx.font = `${Math.round(Math.min(iw, ih) * 0.22)}px ${EMOJI_FONT}`
      ctx.fillText(icon, cx, iy + ih * 0.16)
    }
    // the name gets the whole space between the picture and the price, shrinking until it fits
    const nameTop = icon ? iy + ih * 0.29 : iy + 6
    const nameBottom = pill ? iy + ih * 0.85 - 20 : iy + ih - 6
    const { lines, size } = fitName(ctx, sq.name, iw - 12, nameBottom - nameTop)
    ctx.fillStyle = '#1a2620'
    ctx.font = `bold ${size}px system-ui, sans-serif`
    const nameY = (nameTop + nameBottom) / 2
    const step = size * 1.05
    lines.forEach((line, i) => haloText(ctx, line, cx, nameY + (i - (lines.length - 1) / 2) * step, iw - 6))
    // what the square costs: the price while unowned (or the tax), the current rent in the owner's colour
    const owner = deed?.owner ? colorOf(deed.owner) : null
    if (pill) {
      ctx.font = `${rent ? 900 : 'bold'} 28px system-ui, sans-serif`
      const w = Math.min(iw - 6, ctx.measureText(pill).width + 24)
      ctx.fillStyle = rent && owner ? owner : 'rgba(29,42,34,0.12)'
      roundRect(ctx, cx - w / 2, iy + ih * 0.85 - 18, w, 36, 18)
      ctx.fill()
      ctx.fillStyle = rent && owner ? textOn(owner) : sq.kind === 'tax' ? '#8a2b1d' : '#5a4a20'
      ctx.fillText(pill, cx, iy + ih * 0.85 + 1, iw - 12)
    }
  }
  if (deed?.owner) {
    // owner frame
    ctx.strokeStyle = colorOf(deed.owner)
    ctx.lineWidth = 9
    ctx.strokeRect(x + 7, y + 7, PX - 14, PX - 14)
  }
  if (deed?.mortgaged) {
    ctx.fillStyle = 'rgba(10, 12, 20, 0.55)'
    ctx.fillRect(x + 3, y + 3, PX - 6, PX - 6)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 26px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('CẦM CỐ', x + PX / 2, y + PX / 2)
  }
}

/** Dashed spots under the two card piles (positions match DECKS below, in texture space). */
function drawCardSpots(ctx: CanvasRenderingContext2D): void {
  const toTex = (v: number) => ((v + HALF) / SIZE) * TEX
  const spots: [number, number, string, string][] = [
    [-2.1, -1.7, '#f08a24', '? CƠ HỘI'],
    [2.1, 1.7, '#3a86ff', '🎁 KHÍ VẬN'],
  ]
  for (const [wx, wz, color, label] of spots) {
    ctx.save()
    ctx.translate(toTex(wx), toTex(wz))
    ctx.rotate(-Math.PI / 4)
    const w = (2.2 / SIZE) * TEX
    const h = (1.5 / SIZE) * TEX
    ctx.setLineDash([22, 14])
    ctx.lineWidth = 8
    ctx.strokeStyle = color
    roundRect(ctx, -w / 2, -h / 2, w, h, 24)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = color
    ctx.globalAlpha = 0.5
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `bold 40px ${EMOJI_FONT}`
    ctx.fillText(label, 0, h / 2 + 36)
    ctx.restore()
  }
}

function drawBoard(state: TyphuState, colorOf: (owner: string) => string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = TEX
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#0f3d2a'
    ctx.fillRect(0, 0, TEX, TEX)
    // centre: soft felt with an inner rule and the title on the diagonal
    const felt = ctx.createRadialGradient(TEX / 2, TEX / 2, PX, TEX / 2, TEX / 2, PX * 6.5)
    felt.addColorStop(0, '#e4f1e2')
    felt.addColorStop(1, '#bcd8bf')
    ctx.fillStyle = felt
    ctx.fillRect(PX, PX, PX * 9, PX * 9)
    ctx.strokeStyle = '#0f3d2a'
    ctx.lineWidth = 6
    ctx.strokeRect(PX + 24, PX + 24, PX * 9 - 48, PX * 9 - 48)
    ctx.save()
    ctx.translate(TEX / 2, TEX / 2)
    ctx.rotate(-Math.PI / 4)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 200px system-ui, sans-serif'
    ctx.fillStyle = 'rgba(15,61,42,0.25)'
    ctx.fillText('CỜ TỶ PHÚ', 6, 10)
    ctx.fillStyle = '#c0392b'
    ctx.fillText('CỜ TỶ PHÚ', 0, 0)
    ctx.restore()
    BOARD.forEach((_, square) => drawSquare(ctx, square, state.deeds[square] ?? null, rentTag(state, square), colorOf))
    drawCardSpots(ctx)
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

// --- frame and surface -----------------------------------------------------------------------

/** Wooden board with a raised rail and brass inlay, as on the Ludo table. */
function Frame({ theme }: { theme: SceneTheme }) {
  const m = sceneryMaterials()
  const rail = 0.34
  const railC = HALF + 0.12 + rail / 2
  const brassC = HALF + 0.14
  const brassY = TOP + 0.07
  return (
    <group>
      {theme === 'room' && (
        <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={m.table} raycast={noRaycast}>
          <circleGeometry args={[26, 64]} />
        </mesh>
      )}
      <mesh position={[0, 0.02, 0]} material={m.frameH} castShadow receiveShadow raycast={noRaycast}>
        <boxGeometry args={[SIZE + 1.35, 0.14, SIZE + 1.35]} />
      </mesh>
      <mesh position={[0, TOP / 2 - 0.02, 0]} material={m.frameH} castShadow receiveShadow raycast={noRaycast}>
        <boxGeometry args={[SIZE + 0.95, TOP, SIZE + 0.95]} />
      </mesh>
      {[1, -1].map((s) => (
        <group key={s}>
          <mesh position={[0, TOP, s * railC]} material={m.frameH} castShadow receiveShadow raycast={noRaycast}>
            <boxGeometry args={[SIZE + 0.95, 0.12, rail]} />
          </mesh>
          <mesh position={[s * railC, TOP, 0]} material={m.frameV} castShadow receiveShadow raycast={noRaycast}>
            <boxGeometry args={[rail, 0.12, SIZE + 0.27]} />
          </mesh>
          <Bx s={[SIZE + 0.3, 0.03, 0.05]} p={[0, brassY, s * brassC]} c={BRASS} rough={0.3} metal={0.85} shadow={false} />
          <Bx s={[0.05, 0.03, SIZE + 0.3]} p={[s * brassC, brassY, 0]} c={BRASS} rough={0.3} metal={0.85} shadow={false} />
        </group>
      ))}
    </group>
  )
}

function Surface({ state, infos, onSelect }: { state: TyphuState; infos: PlayerInfo[]; onSelect: (square: number) => void }) {
  const key = JSON.stringify(state.deeds) + infos.map((i) => i.color).join()
  const texture = useMemo(
    () => drawBoard(state, (owner) => infos.find((i) => i.player.username === owner)?.color ?? '#888888'),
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
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, TOP - 0.018, 0]} receiveShadow onClick={onClick}>
      <planeGeometry args={[SIZE, SIZE]} />
      <meshStandardMaterial map={texture} roughness={0.78} />
    </mesh>
  )
}

function Highlight({ square, reducedMotion }: { square: number | null; reducedMotion: boolean }) {
  const ref = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (ref.current) ref.current.scale.setScalar(reducedMotion ? 1 : 1 + Math.sin(clock.elapsedTime * 4) * 0.04)
  })
  if (square === null) return null
  const { x, z } = cellCenter(square)
  return (
    <group ref={ref} position={[x, TOP + 0.01, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <ringGeometry args={[CELL * 0.42, CELL * 0.52, 4, 1, Math.PI / 4]} />
        <meshBasicMaterial color="#f5c842" toneMapped={false} />
      </mesh>
    </group>
  )
}

// --- buildings -------------------------------------------------------------------------------

/** Drops in with a little overshoot when it appears (a house built, a hotel replacing four houses). */
function PopIn({ children, position, reducedMotion }: { children: ReactNode; position: [number, number, number]; reducedMotion: boolean }) {
  const ref = useRef<Group>(null)
  const t = useRef(reducedMotion ? 1 : 0)
  useFrame((_, dt) => {
    const g = ref.current
    if (!g || t.current >= 1) return
    t.current = Math.min(1, t.current + dt / 0.45)
    const k = t.current
    g.scale.setScalar(k < 0.6 ? (k / 0.6) * 1.25 : 1.25 - ((k - 0.6) / 0.4) * 0.25)
    g.position.y = position[1] + (1 - k) * 0.8
  })
  return (
    <group ref={ref} position={position} scale={reducedMotion ? 1 : 0}>
      {children}
    </group>
  )
}

function House() {
  return (
    <group>
      <Bx s={[0.17, 0.14, 0.17]} p={[0, 0.07, 0]} c="#1f9d55" coat={0.5} rough={0.4} />
      <Co s={[0.15, 0.12]} p={[0, 0.2, 0]} r={[0, Math.PI / 4, 0]} c="#16723d" rough={0.5} />
    </group>
  )
}

function Hotel() {
  return (
    <group>
      <Bx s={[0.5, 0.24, 0.2]} p={[0, 0.12, 0]} c="#c0392b" coat={0.5} rough={0.4} />
      <Bx s={[0.54, 0.04, 0.24]} p={[0, 0.26, 0]} c="#8e2a1f" rough={0.5} />
    </group>
  )
}

function Buildings({ deeds, reducedMotion }: { deeds: ReadonlyArray<TyphuDeed | null>; reducedMotion: boolean }) {
  return (
    <>
      {deeds.map((deed, square) => {
        if (!deed || deed.houses === 0) return null
        const c = cellCenter(square)
        const n = inward(square)
        // on the colour band, lined up across it
        const bx = c.x - n.x * CELL * 0.37
        const bz = c.z - n.z * CELL * 0.37
        const ax = Math.abs(n.z)
        const az = Math.abs(n.x)
        if (deed.houses === TYPHU_HOTEL) {
          return (
            <PopIn key={`${square}h`} position={[bx, TOP, bz]} reducedMotion={reducedMotion}>
              <group rotation={[0, az ? Math.PI / 2 : 0, 0]}>
                <Hotel />
              </group>
            </PopIn>
          )
        }
        return Array.from({ length: deed.houses }, (_, i) => {
          const off = (i - (deed.houses - 1) / 2) * 0.24
          return (
            <PopIn key={`${square}:${i}`} position={[bx + ax * off, TOP, bz + az * off]} reducedMotion={reducedMotion}>
              <House />
            </PopIn>
          )
        })
      })}
    </>
  )
}

// --- cards -----------------------------------------------------------------------------------

const CARD_W = 1.9
const CARD_D = 1.2
const DECK_COLORS: Record<DeckId, { bg: string; fg: string }> = { chance: { bg: '#f08a24', fg: '#3a1d04' }, chest: { bg: '#3a86ff', fg: '#06183a' } }
/** Where each pile sits on the centre felt (across the diagonal, as on the classic board). */
const DECKS: Record<DeckId, { x: number; z: number; rot: number }> = { chance: { x: -2.1, z: -1.7, rot: Math.PI / 4 }, chest: { x: 2.1, z: 1.7, rot: Math.PI / 4 } }
/** Where the drawn card lands face up. */
const REVEAL = { x: 1.6, z: -1.9, rot: -0.12 }

function cardCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 324
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx, canvas.width, canvas.height)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

const backCache = new Map<DeckId, CanvasTexture>()
function cardBack(deck: DeckId): CanvasTexture {
  let t = backCache.get(deck)
  if (!t) {
    const { bg, fg } = DECK_COLORS[deck]
    t = cardCanvas((ctx, w, h) => {
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#fff6dc'
      ctx.lineWidth = 10
      ctx.strokeRect(14, 14, w - 28, h - 28)
      ctx.fillStyle = fg
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 120px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif'
      ctx.fillText(deck === 'chance' ? '?' : '🎁', w / 2, h / 2 - 30)
      ctx.font = 'bold 52px system-ui, sans-serif'
      ctx.fillText(DECK_NAMES[deck].toUpperCase(), w / 2, h - 66)
    })
    backCache.set(deck, t)
  }
  return t
}

function Deck({ deck }: { deck: DeckId }) {
  const d = DECKS[deck]
  return (
    <group position={[d.x, TOP, d.z]} rotation={[0, d.rot, 0]}>
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow raycast={noRaycast}>
        <boxGeometry args={[CARD_W, 0.12, CARD_D]} />
        <meshStandardMaterial color="#fff6dc" roughness={0.8} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.121, 0]} raycast={noRaycast}>
        <planeGeometry args={[CARD_W, CARD_D]} />
        <meshStandardMaterial map={cardBack(deck)} roughness={0.6} />
      </mesh>
    </group>
  )
}

/** The newest drawn card: lifts off its pile, flips over in the air and lands face up. */
function DrawnCard({ state, nonce, reducedMotion }: { state: TyphuState; nonce: number; reducedMotion: boolean }) {
  const card = state.lastCard
  const group = useRef<Group>(null)
  const t = useRef(1)
  const face = useMemo(() => {
    if (!card) return null
    const { bg, fg } = DECK_COLORS[card.deck]
    return cardCanvas((ctx, w, h) => {
      ctx.fillStyle = '#fffaf0'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, 64)
      ctx.fillStyle = fg
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 40px system-ui, sans-serif'
      ctx.fillText(DECK_NAMES[card.deck].toUpperCase(), w / 2, 34)
      ctx.fillStyle = '#1d2a22'
      ctx.font = 'bold 34px system-ui, sans-serif'
      const lines = wrapLines(ctx, cardText(card.deck, card.card), w - 50).slice(0, 5)
      lines.forEach((line, i) => ctx.fillText(line, w / 2, 64 + (h - 64) / 2 + (i - (lines.length - 1) / 2) * 42, w - 30))
    })
  }, [card])
  useEffect(() => () => face?.dispose(), [face])
  useEffect(() => {
    if (nonce) t.current = reducedMotion ? 1 : 0
  }, [nonce, reducedMotion])
  useFrame((_, dt) => {
    const g = group.current
    if (!g || !card) return
    if (t.current < 1) t.current = Math.min(1, t.current + dt / 1.1)
    const k = t.current
    const e = k * k * (3 - 2 * k)
    const from = DECKS[card.deck]
    g.position.set(from.x + (REVEAL.x - from.x) * e, TOP + 0.14 + Math.sin(Math.PI * k) * 2.2, from.z + (REVEAL.z - from.z) * e)
    g.rotation.set(Math.PI * (1 - e), from.rot + (REVEAL.rot - from.rot) * e, 0)
  })
  if (!card || !face) return null
  return (
    <group ref={group} position={[REVEAL.x, TOP + 0.14, REVEAL.z]} rotation={[0, REVEAL.rot, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} castShadow raycast={noRaycast}>
        <planeGeometry args={[CARD_W, CARD_D]} />
        <meshStandardMaterial map={face} roughness={0.6} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, Math.PI]} position={[0, -0.002, 0]} raycast={noRaycast}>
        <planeGeometry args={[CARD_W, CARD_D]} />
        <meshStandardMaterial map={cardBack(card.deck)} roughness={0.6} side={DoubleSide} />
      </mesh>
    </group>
  )
}

// --- dice ------------------------------------------------------------------------------------

interface Throw {
  spins: number
  land: [number, number][]
  from: [number, number][]
}

/** Landing and throwing spots of both dice, thrown from the side of the board `square` is on. */
function throwFrom(square: number, spins: number): Throw {
  const at = cellCenter(square)
  const len = Math.hypot(at.x, at.z) || 1
  const out = { x: at.x / len, z: at.z / len }
  const side = { x: -out.z, z: out.x }
  const spreads = [-0.5, 0.5]
  return {
    spins,
    land: spreads.map((s): [number, number] => [out.x * 0.9 + side.x * s, out.z * 0.9 + side.z * s]),
    from: spreads.map((s): [number, number] => [out.x * 4.2 + side.x * s * 0.4, out.z * 4.2 + side.z * s * 0.4]),
  }
}

/**
 * Thrown from the roller's side of the board onto the centre felt; they stay until the next throw.
 * The spot is fixed per throw, so the dice do not follow the token while it walks.
 */
function TableDice({ state, spots, spins, reducedMotion }: { state: TyphuState; spots: Record<string, ShownSpot>; spins: number; reducedMotion: boolean }) {
  const lastRoll = [...state.log].reverse().find((e) => e.type === 'roll')
  const roller = lastRoll?.user ?? state.players[state.turn]?.username
  const square = roller ? (spots[roller]?.square ?? 0) : 0
  const [shot, setShot] = useState(() => throwFrom(square, spins))
  if (shot.spins !== spins) setShot(throwFrom(square, spins))
  const values = state.dice ?? [1, 1]
  return (
    <>
      {values.map((value, i) => (
        <Die3D key={i} value={value} nonce={spins} land={shot.land[i]} from={shot.from[i]} used={false} reducedMotion={reducedMotion} surface={TOP} size={0.72} />
      ))}
    </>
  )
}

// --- tokens ----------------------------------------------------------------------------------

interface TokenProps {
  info: PlayerInfo
  x: number
  z: number
  ms: number
  jump: boolean
  active: boolean
  scale: number
  reducedMotion: boolean
}

function Token({ info, x, z, ms, jump, active, scale, reducedMotion }: TokenProps) {
  const group = useRef<Group>(null)
  const inner = useRef<Group>(null)
  const halo = useRef<Group>(null)
  const anim = useRef({ from: new Vector3(x, 0, z), to: new Vector3(x, 0, z), t: 1, dur: 0.2, arc: 0.38, spin: false, squash: 0 })

  useEffect(() => {
    const a = anim.current
    const g = group.current
    const here = g ? new Vector3(g.position.x, 0, g.position.z) : new Vector3(x, 0, z)
    const next = new Vector3(x, 0, z)
    if (reducedMotion || here.distanceTo(next) < 1e-3) {
      a.from.copy(next)
      a.to.copy(next)
      a.t = 1
      if (g) g.position.set(next.x, 0, next.z)
      return
    }
    a.from.copy(here)
    a.to.copy(next)
    a.t = 0
    a.spin = jump
    // A hop per square; a short slide when a neighbour arrives and the stack makes room.
    a.dur = ms > 0 ? Math.max(0.08, (ms / 1000) * 0.9) : 0.25
    a.arc = jump ? 2.6 : ms > 0 ? 0.38 : 0
  }, [x, z, ms, jump, reducedMotion])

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
      if (inner.current) inner.current.rotation.y = a.spin ? a.t * Math.PI * 4 : 0
      if (a.t >= 1 && a.arc > 0) a.squash = 1
    }
    if (a.squash > 0) a.squash = Math.max(0, a.squash - dt * 7)
    const bob = active && a.t >= 1 && !reducedMotion ? 0.06 + Math.sin(clock.elapsedTime * 4) * 0.05 : 0
    if (inner.current) {
      inner.current.position.y = TOP + lift + bob
      const sq = a.squash * 0.18
      inner.current.scale.set(1 + sq, 1 - sq, 1 + sq)
    }
    if (halo.current) {
      const s = 1 + (reducedMotion ? 0 : Math.sin(clock.elapsedTime * 5) * 0.1)
      halo.current.scale.set(s, 1, s)
    }
  })

  return (
    <group ref={group} position={[x, 0, z]}>
      {active && (
        <group ref={halo} position={[0, TOP + 0.02, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
            <ringGeometry args={[0.36 * scale + 0.08, 0.48 * scale + 0.1, 32]} />
            <meshBasicMaterial color="#ffd166" transparent opacity={0.9} toneMapped={false} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} scale={1.9 * scale + 0.4} raycast={noRaycast} renderOrder={2}>
            <circleGeometry args={[0.5, 24]} />
            <meshBasicMaterial map={glowTexture()} color="#ffd166" transparent opacity={0.7} depthWrite={false} blending={AdditiveBlending} fog={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
          </mesh>
        </group>
      )}
      {/* player-coloured footprint, so every token shows whose it is from any angle */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, TOP + 0.012, 0]} raycast={noRaycast} renderOrder={1}>
        <circleGeometry args={[0.42 * scale + 0.05, 28]} />
        <meshBasicMaterial color={info.color} transparent opacity={0.65} depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </mesh>
      <group ref={inner} position={[0, TOP, 0]}>
        <CharacterFigure id={info.characterId} color={info.color} scale={scale} />
      </group>
    </group>
  )
}

function Tokens({ state, infos, spots, reducedMotion }: { state: TyphuState; infos: PlayerInfo[]; spots: Record<string, ShownSpot>; reducedMotion: boolean }) {
  const alive = infos.filter((i) => !i.player.bankrupt)
  const turnName = state.phase === 'over' ? null : state.players[state.turn]?.username
  const squareOf = (i: PlayerInfo) => spots[i.player.username]?.square ?? i.player.position
  return (
    <>
      {alive.map((info) => {
        const square = squareOf(info)
        const sharing = alive.filter((o) => squareOf(o) === square)
        const n = sharing.length
        const c = cellCenter(square)
        const spread = n > 1 ? CELL * 0.24 : 0
        const angle = (sharing.indexOf(info) / Math.max(1, n)) * Math.PI * 2 + Math.PI / 4
        const spot = spots[info.player.username]
        return (
          <Token
            key={info.player.username}
            info={info}
            x={c.x + Math.cos(angle) * spread}
            z={c.z + Math.sin(angle) * spread}
            ms={spot?.ms ?? 0}
            jump={spot?.jump ?? false}
            active={info.player.username === turnName}
            scale={n > 2 ? 0.46 : 0.6}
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
    const dist = Math.max(11, Math.max(7.8 / (tan * aspect), 8.6 / tan) * 1.08)
    // steep enough that the far row of squares stays readable, with a little tilt for depth
    const dir = new Vector3(0, 0.9, 0.44).normalize()
    camera.position.copy(dir.multiplyScalar(dist)).add(new Vector3(0, 0, 0.5))
    controls.current?.update()
  }, [camera, size.width, size.height])
  useFrame(() => controls.current?.update())
  return null
}

function Scene({ theme, state, infos, spots, selected, onSelect, reducedMotion, spins, cards }: Board3DProps) {
  const [small] = useState(isLowPower)
  const cur = infos[state.turn]
  const curSquare = cur ? (spots[cur.player.username]?.square ?? cur.player.position) : null
  const spot = useMemo(() => {
    if (!cur || curSquare === null || state.phase === 'over') return null
    const c = cellCenter(curSquare)
    return { x: c.x, z: c.z, color: cur.color }
  }, [cur, curSquare, state.phase])
  return (
    <>
      <Atmosphere theme={theme} />
      <Lights active={spot} reducedMotion={reducedMotion} shadowSize={shadowSize()} seatLight={!small} theme={theme} />
      <Dust count={small ? 24 : 48} reducedMotion={reducedMotion} theme={theme} />
      <Backdrop theme={theme} reducedMotion={reducedMotion} lowPower={small} />
      <Frame theme={theme} />
      <Surface state={state} infos={infos} onSelect={onSelect} />
      <Highlight square={selected} reducedMotion={reducedMotion} />
      <Buildings deeds={state.deeds} reducedMotion={reducedMotion} />
      <Deck deck="chance" />
      <Deck deck="chest" />
      <DrawnCard state={state} nonce={cards} reducedMotion={reducedMotion} />
      <TableDice state={state} spots={spots} spins={spins} reducedMotion={reducedMotion} />
      <Tokens state={state} infos={infos} spots={spots} reducedMotion={reducedMotion} />
      <CameraRig reducedMotion={reducedMotion} />
      <AdaptiveQuality />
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
          dpr={canvasDpr()}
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
