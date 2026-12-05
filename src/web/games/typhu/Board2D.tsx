// 2D Cờ tỷ phú board: an 11x11 CSS grid in a wooden, brass-lined frame like the Ludo board. Every
// square is a button that opens its details; the centre shows whatever the match passes (dice,
// last card, pot) over a felt with the title ribbon and the two card spots. The four corners have
// their own artwork, owned squares get the owner's frame and a rent pill, and houses are little house
// shapes. Tokens are drawn in a layer of their own at their displayed square (`spots`, see ./playback),
// just off the square's inner edge so the name stays visible, and hop in on every step; houses pop
// up when built (keyframes in ./Fx).
import { memo, type CSSProperties, type ReactNode } from 'react'
import { BOARD, GROUP_COLORS, isBuyable } from '../../../shared/games/typhu/board'
import type { TyphuState } from '../../../shared/games/typhu/types'
import { cx } from '../../lib/cx'
import { cellOf, money, rentTag, sideOf, squareIcon, textOn, type PlayerInfo } from './model'
import type { ShownSpot } from './playback'

type Edge = 'bottom' | 'top' | 'left' | 'right'

const BAND: Record<Edge, string> = {
  bottom: 'inset-x-0 top-0 h-[24%]',
  top: 'inset-x-0 bottom-0 h-[24%]',
  left: 'inset-y-0 right-0 w-[24%]',
  right: 'inset-y-0 left-0 w-[24%]',
}
/** Gloss over a colour band, lit from its outer edge. */
const BAND_GLOSS: Record<Edge, string> = {
  bottom: 'linear-gradient(180deg, rgba(255,255,255,0.35), rgba(255,255,255,0) 60%, rgba(0,0,0,0.12))',
  top: 'linear-gradient(0deg, rgba(255,255,255,0.35), rgba(255,255,255,0) 60%, rgba(0,0,0,0.12))',
  left: 'linear-gradient(270deg, rgba(255,255,255,0.35), rgba(255,255,255,0) 60%, rgba(0,0,0,0.12))',
  right: 'linear-gradient(90deg, rgba(255,255,255,0.35), rgba(255,255,255,0) 60%, rgba(0,0,0,0.12))',
}
/** Text area of a lot: the square minus its colour band. */
const BAND_INNER: Record<Edge, string> = {
  bottom: 'inset-x-[4%] bottom-[4%] top-[26%]',
  top: 'inset-x-[4%] top-[4%] bottom-[26%]',
  left: 'inset-y-[4%] left-[4%] right-[26%]',
  right: 'inset-y-[4%] right-[4%] left-[26%]',
}
/** Buildings line up on the colour band. */
const BUILD_ROW: Record<Edge, string> = {
  bottom: 'inset-x-0 top-0 h-[24%] flex-row',
  top: 'inset-x-0 bottom-0 h-[24%] flex-row',
  left: 'inset-y-0 right-0 w-[24%] flex-col',
  right: 'inset-y-0 left-0 w-[24%] flex-col',
}
/**
 * Tokens stand just inside the board, against the inner edge of their square, so they never hide its
 * name or price; corner squares hold them off their inner corner.
 */
const TOKEN_SPOT: Record<Edge, string> = {
  bottom: 'inset-x-0 top-0 -translate-y-[85%] justify-center -space-x-[0.8cqmin]',
  top: 'inset-x-0 bottom-0 translate-y-[85%] justify-center -space-x-[0.8cqmin]',
  left: 'inset-y-0 right-0 translate-x-[85%] flex-col justify-center -space-y-[0.8cqmin]',
  right: 'inset-y-0 left-0 -translate-x-[85%] flex-col justify-center -space-y-[0.8cqmin]',
}
const CORNER_SPOT: Record<number, string> = {
  0: 'left-0 top-0 -translate-x-[70%] -translate-y-[70%]',
  10: 'right-0 top-0 translate-x-[70%] -translate-y-[70%]',
  20: 'right-0 bottom-0 translate-x-[70%] translate-y-[70%]',
  30: 'left-0 bottom-0 -translate-x-[70%] translate-y-[70%]',
}

const PAPER = 'linear-gradient(135deg, #fffaf0 0%, #f4ecd6 100%)'
const TINT: Partial<Record<string, string>> = {
  chance: 'linear-gradient(135deg, #fff4e3 0%, #fbd9ad 100%)',
  chest: 'linear-gradient(135deg, #eef5ff 0%, #c9dcfb 100%)',
  tax: 'linear-gradient(135deg, #fff1ee 0%, #f3d3cc 100%)',
  station: 'linear-gradient(135deg, #f6f4ef 0%, #ddd8cc 100%)',
  utility: 'linear-gradient(135deg, #f3fbf4 0%, #d5ecd9 100%)',
}

// Text sizes are in container units of the board grid (cqmin), so they grow with the board itself
// rather than with the window: a square is about 9cqmin wide.
/** Square names: bold with a light halo so they stay readable over the picture and tints. */
const NAME = 'line-clamp-3 min-h-0 break-words font-bold [text-shadow:0_0_2px_#fffaf0,0_0_3px_#fffaf0]'
const TINY = 'text-[1.15cqmin]'

/** Longer names get a smaller size so every word fits in the square. */
function nameSize(name: string): string {
  if (name.length <= 10) return 'text-[1.4cqmin]'
  if (name.length <= 16) return 'text-[1.25cqmin]'
  return 'text-[1.1cqmin]'
}

/** Artwork of the four corner squares. */
function Corner({ square }: { square: number }) {
  if (square === 0) {
    return (
      <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-[4%] bg-[radial-gradient(circle_at_30%_30%,#fff6e0,#f6d9a6)] text-center">
        <span className={cx('font-semibold text-[#7a4a12]', TINY)}>Nhận {money(200)}</span>
        <span className="font-display text-[1.9cqmin] font-black leading-none tracking-tight text-[#c0392b] [text-shadow:1px_1px_0_#fff]">XUẤT PHÁT</span>
        <span aria-hidden="true" className="text-[3.6cqmin] font-black leading-none text-[#c0392b]">
          ←
        </span>
      </span>
    )
  }
  if (square === 10) {
    return (
      <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,#ffe2b8,#f7b267)]">
        {/* the cell, in the corner nearest the board centre, behind bars */}
        <span
          className="absolute right-0 top-0 grid h-[66%] w-[66%] place-items-center border-b-2 border-l-2 border-[#3d2a1a] bg-[#f08a24]"
          style={{ backgroundImage: 'repeating-linear-gradient(90deg, transparent 0 14%, rgba(40,26,14,0.85) 14% 19%)' }}
        >
          <span className="rounded bg-[#fff6e0]/90 px-[6%] font-display text-[1.6cqmin] font-black text-[#3d2a1a]">NHÀ TÙ</span>
        </span>
        <span className={cx('absolute bottom-[4%] left-[6%] font-semibold text-[#5a3410]', TINY)}>Thăm tù</span>
      </span>
    )
  }
  if (square === 20) {
    return (
      <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-[3%] bg-[radial-gradient(circle_at_50%_40%,#ffffff,#f3d9d6)] text-center">
        <span aria-hidden="true" className="text-[3.4cqmin] leading-none">
          🚗
        </span>
        <span className="font-display text-[1.6cqmin] font-black leading-none text-[#c0392b]">BÃI ĐỖ XE</span>
        <span className={cx('font-semibold text-[#7a2a22]', TINY)}>Nghỉ chân</span>
      </span>
    )
  }
  return (
    <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-[3%] bg-[radial-gradient(circle_at_50%_40%,#ffffff,#cfe0fb)] text-center">
      <span aria-hidden="true" className="text-[3.4cqmin] leading-none">
        👮
      </span>
      <span className="font-display text-[1.6cqmin] font-black leading-none text-[#1f4fa0]">VÀO TÙ</span>
      <span className={cx('font-semibold text-[#1f3a6a]', TINY)}>Đi thẳng vào tù</span>
    </span>
  )
}

/** A little house (or a wider red hotel) cut as a pentagon. */
function Building({ hotel = false }: { hotel?: boolean }) {
  return (
    <span
      className={cx('typhu-pop block', hotel ? 'h-[1.3cqmin] w-[2.4cqmin] bg-[#c0392b]' : 'size-[1.15cqmin] bg-[#1f9d55]')}
      style={{ clipPath: 'polygon(50% 0, 100% 40%, 100% 100%, 0 100%, 0 40%)', boxShadow: 'inset 0 -2px 0 rgba(0,0,0,0.25)' }}
    />
  )
}

/** Centre felt: a fine diamond weave, the diagonal ribbon and the two card spots. */
function CentreArt() {
  const spot = 'absolute grid h-[17%] w-[27%] place-items-center rounded-lg border-2 border-dashed text-[1.6cqmin] font-black tracking-wide'
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <span
        className="absolute inset-0"
        style={{ backgroundImage: 'repeating-linear-gradient(45deg, rgba(15,61,42,0.05) 0 2px, transparent 2px 22px), repeating-linear-gradient(-45deg, rgba(15,61,42,0.05) 0 2px, transparent 2px 22px)' }}
      />
      <span className="absolute left-1/2 top-1/2 h-[13%] w-[150%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-[linear-gradient(180deg,#d64535,#a92a1e)] opacity-15" />
      <span className={cx(spot, 'left-[9%] top-[13%] -rotate-45 border-[#f08a24] bg-[#f08a24]/10 text-[#c06a10]')}>? CƠ HỘI</span>
      <span className={cx(spot, 'bottom-[13%] right-[9%] -rotate-45 border-[#3a86ff] bg-[#3a86ff]/10 text-[#1f5fbf]')}>🎁 KHÍ VẬN</span>
    </span>
  )
}

interface Board2DProps {
  state: TyphuState
  infos: PlayerInfo[]
  /** Displayed square per player while tokens walk. */
  spots: Record<string, ShownSpot>
  selected: number | null
  onSelect: (square: number) => void
  center: ReactNode
}

export const Board2D = memo(function Board2D({ state, infos, spots, selected, onSelect, center }: Board2DProps) {
  const turnName = state.phase === 'over' ? null : state.players[state.turn]?.username
  const squareOf = (i: PlayerInfo) => spots[i.player.username]?.square ?? i.player.position
  return (
    <div className="typhu-frame aspect-square h-full max-h-full w-auto max-w-full">
      <div className="grid h-full w-full grid-cols-11 grid-rows-11 gap-px bg-[#2b3a2f] [container-type:size]">
        {BOARD.map((sq, square) => {
          const { row, col } = cellOf(square)
          const deed = state.deeds[square]
          const owner = deed?.owner ? infos.find((i) => i.player.username === deed.owner) : undefined
          const side = sideOf(square)
          const edge = side === 'corner' ? null : side
          const here = infos.filter((i) => !i.player.bankrupt && squareOf(i) === square)
          const group = sq.kind === 'lot' ? GROUP_COLORS[sq.group] : null
          const price = isBuyable(sq) && !deed?.owner ? money(sq.price) : sq.kind === 'tax' ? money(sq.amount) : null
          const rent = owner ? rentTag(state, square) : null
          const icon = squareIcon(square)
          const cellStyle: CSSProperties = { gridRow: row + 1, gridColumn: col + 1, background: TINT[sq.kind] ?? PAPER }
          return (
            <button
              key={square}
              type="button"
              onClick={() => onSelect(square)}
              aria-label={`${sq.name}${owner ? `, chủ: ${owner.name}` : ''}${here.length ? `, có ${here.map((h) => h.name).join(', ')}` : ''}`}
              aria-pressed={selected === square}
              className="relative overflow-hidden text-[#1d2a22] transition hover:brightness-95 aria-pressed:z-10 aria-pressed:ring-2 aria-pressed:ring-brass-400"
              style={cellStyle}
            >
              {edge === null ? (
                <Corner square={square} />
              ) : (
                <>
                  {group && (
                    <span aria-hidden="true" className={`absolute ${BAND[edge]}`} style={{ background: group }}>
                      <span className="absolute inset-0" style={{ background: BAND_GLOSS[edge] }} />
                    </span>
                  )}
                  <span className={cx('pointer-events-none absolute flex flex-col items-center justify-center gap-[3%] text-center leading-[1.05]', group ? BAND_INNER[edge] : 'inset-[6%]')}>
                    {icon && (
                      <span aria-hidden="true" className="shrink-0 text-[1.5cqmin] leading-none">
                        {icon}
                      </span>
                    )}
                    <span className={cx(NAME, nameSize(sq.name))}>{sq.name}</span>
                    {price && <span className={cx('shrink-0 rounded-full bg-[#1d2a22]/10 px-[8%] font-bold', TINY, sq.kind === 'tax' ? 'text-[#8a2b1d]' : 'text-[#5a4a20]')}>{price}</span>}
                    {rent && owner && (
                      <span className={cx('shrink-0 rounded-full px-[8%] font-black shadow-sm', TINY)} style={{ background: owner.color, color: textOn(owner.color) }}>
                        {rent}
                      </span>
                    )}
                  </span>
                </>
              )}
              {owner && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ boxShadow: `inset 0 0 0 0.35cqmin ${owner.color}` }} />
              )}
              {deed && deed.houses > 0 && edge && (
                <span aria-hidden="true" className={cx('pointer-events-none absolute flex items-center justify-center gap-[6%]', BUILD_ROW[edge])}>
                  {deed.houses === 5 ? <Building key="hotel" hotel /> : Array.from({ length: deed.houses }, (_, i) => <Building key={i} />)}
                </span>
              )}
              {deed?.mortgaged && (
                <span aria-hidden="true" className="absolute inset-0 grid place-items-center bg-ink-950/55 text-[1.2cqmin] font-bold uppercase text-paper-50">
                  Cầm cố
                </span>
              )}
            </button>
          )
        })}
        <div className="relative col-span-9 col-start-2 row-span-9 row-start-2 grid place-items-center bg-[radial-gradient(circle,#e6f2e3,#b9d6bd)] p-[3%]">
          <CentreArt />
          <div className="relative">{center}</div>
        </div>
        {/* Token layer, above the squares and the felt so tokens can stand just off their square. */}
        {BOARD.map((_, square) => {
          const here = infos.filter((i) => !i.player.bankrupt && squareOf(i) === square)
          if (here.length === 0) return null
          const { row, col } = cellOf(square)
          const side = sideOf(square)
          return (
            <div key={`tokens-${square}`} aria-hidden="true" className="pointer-events-none relative z-20" style={{ gridRow: row + 1, gridColumn: col + 1 }}>
              <span
                className={cx(
                  'absolute',
                  side === 'corner' ? cx('grid gap-[0.2cqmin]', here.length > 1 ? 'grid-cols-2' : 'grid-cols-1', CORNER_SPOT[square]) : cx('flex', TOKEN_SPOT[side]),
                )}
              >
                {here.map((h) => {
                  const spot = spots[h.player.username]
                  const active = h.player.username === turnName
                  return (
                    // Keyed by square: every step mounts the token afresh, which plays its hop.
                    <span key={`${h.idx}:${square}`} className={cx(spot?.jump ? 'typhu-drop' : spot?.ms ? 'typhu-hop' : undefined)} style={{ animationDuration: spot?.ms ? `${spot.ms}ms` : undefined }}>
                      <span
                        className={cx('grid size-[3.3cqmin] place-items-center rounded-full text-[1.3cqmin] font-black shadow-[0_2px_4px_rgba(0,0,0,0.45)] ring-2 ring-white', active && 'typhu-active')}
                        style={{ background: h.color, color: textOn(h.color), outline: active ? '2px solid #f5c842' : undefined }}
                      >
                        {h.badge}
                      </span>
                    </span>
                  )
                })}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
})
