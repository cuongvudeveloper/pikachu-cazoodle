// 2D Cờ tỷ phú board: an 11x11 CSS grid in a wooden, brass-lined frame like the Ludo board. Every
// square is a button that opens its details; the centre shows whatever the match passes (dice,
// last card, pot) over a felt with the title ribbon and the two card spots. The four corners have
// their own artwork, owned squares carry the owner's corner tag, and houses are little house
// shapes. Tokens are drawn at their displayed square (`spots`, see ./playback) and hop in on every
// step; houses pop up when built (keyframes in ./Fx).
import { memo, type CSSProperties, type ReactNode } from 'react'
import { BOARD, GROUP_COLORS, isBuyable } from '../../../shared/games/typhu/board'
import type { TyphuState } from '../../../shared/games/typhu/types'
import { cx } from '../../lib/cx'
import { cellOf, money, sideOf, squareIcon, textOn, type PlayerInfo } from './model'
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
/** The owner tag: a triangle in the outer corner of the square, away from the band. */
const TAG: Record<Edge, string> = {
  bottom: 'bottom-0 right-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]',
  top: 'top-0 left-0 [clip-path:polygon(0_0,100%_0,0_100%)]',
  left: 'bottom-0 left-0 [clip-path:polygon(0_0,100%_100%,0_100%)]',
  right: 'top-0 right-0 [clip-path:polygon(0_0,100%_0,100%_100%)]',
}

const PAPER = 'linear-gradient(135deg, #fffaf0 0%, #f4ecd6 100%)'
const TINT: Partial<Record<string, string>> = {
  chance: 'linear-gradient(135deg, #fff4e3 0%, #fbd9ad 100%)',
  chest: 'linear-gradient(135deg, #eef5ff 0%, #c9dcfb 100%)',
  tax: 'linear-gradient(135deg, #fff1ee 0%, #f3d3cc 100%)',
  station: 'linear-gradient(135deg, #f6f4ef 0%, #ddd8cc 100%)',
  utility: 'linear-gradient(135deg, #f3fbf4 0%, #d5ecd9 100%)',
}

/** Square names: bold with a light halo so they stay readable over the picture and tints. */
const SMALL = 'text-[clamp(6px,1vmin,12px)] [text-shadow:0_0_2px_#fffaf0,0_0_3px_#fffaf0]'
const TINY = 'text-[clamp(5px,0.8vmin,10px)]'

/** Artwork of the four corner squares. */
function Corner({ square }: { square: number }) {
  if (square === 0) {
    return (
      <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-[4%] bg-[radial-gradient(circle_at_30%_30%,#fff6e0,#f6d9a6)] text-center">
        <span className={cx('font-semibold text-[#7a4a12]', TINY)}>Nhận {money(200)}</span>
        <span className="font-display text-[clamp(8px,1.6vmin,18px)] font-black leading-none tracking-tight text-[#c0392b] [text-shadow:1px_1px_0_#fff]">XUẤT PHÁT</span>
        <span aria-hidden="true" className="text-[clamp(14px,3.2vmin,36px)] font-black leading-none text-[#c0392b]">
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
          <span className="rounded bg-[#fff6e0]/90 px-[6%] font-display text-[clamp(7px,1.3vmin,15px)] font-black text-[#3d2a1a]">NHÀ TÙ</span>
        </span>
        <span className={cx('absolute bottom-[4%] left-[6%] font-semibold text-[#5a3410]', TINY)}>Thăm tù</span>
      </span>
    )
  }
  if (square === 20) {
    return (
      <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-[3%] bg-[radial-gradient(circle_at_50%_40%,#ffffff,#f3d9d6)] text-center">
        <span aria-hidden="true" className="text-[clamp(14px,3vmin,34px)] leading-none">
          🚗
        </span>
        <span className="font-display text-[clamp(7px,1.35vmin,16px)] font-black leading-none text-[#c0392b]">BÃI ĐỖ XE</span>
        <span className={cx('font-semibold text-[#7a2a22]', TINY)}>Nghỉ chân</span>
      </span>
    )
  }
  return (
    <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-[3%] bg-[radial-gradient(circle_at_50%_40%,#ffffff,#cfe0fb)] text-center">
      <span aria-hidden="true" className="text-[clamp(14px,3vmin,34px)] leading-none">
        👮
      </span>
      <span className="font-display text-[clamp(7px,1.35vmin,16px)] font-black leading-none text-[#1f4fa0]">VÀO TÙ</span>
      <span className={cx('font-semibold text-[#1f3a6a]', TINY)}>Đi thẳng vào tù</span>
    </span>
  )
}

/** A little house (or a wider red hotel) cut as a pentagon. */
function Building({ hotel = false }: { hotel?: boolean }) {
  return (
    <span
      className={cx('typhu-pop block', hotel ? 'h-[clamp(6px,1.1vmin,12px)] w-[clamp(11px,2vmin,22px)] bg-[#c0392b]' : 'size-[clamp(5px,0.95vmin,10px)] bg-[#1f9d55]')}
      style={{ clipPath: 'polygon(50% 0, 100% 40%, 100% 100%, 0 100%, 0 40%)', boxShadow: 'inset 0 -2px 0 rgba(0,0,0,0.25)' }}
    />
  )
}

/** Centre felt: a fine diamond weave, the diagonal ribbon and the two card spots. */
function CentreArt() {
  const spot = 'absolute grid h-[17%] w-[27%] place-items-center rounded-lg border-2 border-dashed text-[clamp(7px,1.3vmin,15px)] font-black tracking-wide'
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
      <div className="grid h-full w-full grid-cols-11 grid-rows-11 gap-px bg-[#2b3a2f]">
        {BOARD.map((sq, square) => {
          const { row, col } = cellOf(square)
          const deed = state.deeds[square]
          const owner = deed?.owner ? infos.find((i) => i.player.username === deed.owner) : undefined
          const side = sideOf(square)
          const edge = side === 'corner' ? null : side
          const here = infos.filter((i) => !i.player.bankrupt && squareOf(i) === square)
          const group = sq.kind === 'lot' ? GROUP_COLORS[sq.group] : null
          const price = isBuyable(sq) && !deed?.owner ? money(sq.price) : sq.kind === 'tax' ? money(sq.amount) : null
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
                      <span aria-hidden="true" className="text-[clamp(9px,1.7vmin,19px)] leading-none">
                        {icon}
                      </span>
                    )}
                    <span className={cx('line-clamp-2 font-bold', SMALL)}>{sq.name}</span>
                    {price && <span className={cx('rounded-full bg-[#1d2a22]/10 px-[8%] font-bold', TINY, sq.kind === 'tax' ? 'text-[#8a2b1d]' : 'text-[#5a4a20]')}>{price}</span>}
                  </span>
                </>
              )}
              {owner && (
                <>
                  <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ boxShadow: `inset 0 0 0 2px ${owner.color}` }} />
                  {edge && <span aria-hidden="true" className={cx('pointer-events-none absolute size-[34%]', TAG[edge])} style={{ background: owner.color }} />}
                </>
              )}
              {deed && deed.houses > 0 && edge && (
                <span aria-hidden="true" className={cx('pointer-events-none absolute flex items-center justify-center gap-[6%]', BUILD_ROW[edge])}>
                  {deed.houses === 5 ? <Building key="hotel" hotel /> : Array.from({ length: deed.houses }, (_, i) => <Building key={i} />)}
                </span>
              )}
              {deed?.mortgaged && (
                <span aria-hidden="true" className="absolute inset-0 grid place-items-center bg-ink-950/55 text-[clamp(6px,0.9vmin,10px)] font-bold uppercase text-paper-50">
                  Cầm cố
                </span>
              )}
              {here.length > 0 && (
                <span className="pointer-events-none absolute inset-x-0 bottom-[6%] flex flex-wrap justify-center gap-px">
                  {here.map((h) => {
                    const spot = spots[h.player.username]
                    const active = h.player.username === turnName
                    return (
                      // Keyed by square: every step mounts the token afresh, which plays its hop.
                      <span key={`${h.idx}:${square}`} className={cx(spot?.jump ? 'typhu-drop' : spot?.ms ? 'typhu-hop' : undefined)} style={{ animationDuration: spot?.ms ? `${spot.ms}ms` : undefined }}>
                        <span
                          className={cx('grid size-[clamp(11px,2.3vmin,24px)] place-items-center rounded-full text-[clamp(5px,0.85vmin,9px)] font-bold shadow-md ring-1 ring-white', active && 'typhu-active')}
                          style={{ background: h.color, color: textOn(h.color), outline: active ? '2px solid #f5c842' : undefined }}
                        >
                          {h.badge}
                        </span>
                      </span>
                    )
                  })}
                </span>
              )}
            </button>
          )
        })}
        <div className="relative col-span-9 col-start-2 row-span-9 row-start-2 grid place-items-center bg-[radial-gradient(circle,#e6f2e3,#b9d6bd)] p-[3%]">
          <CentreArt />
          <div className="relative">{center}</div>
        </div>
      </div>
    </div>
  )
})
