// 2D Cờ tỷ phú board: an 11x11 CSS grid in a wooden, brass-lined frame like the Ludo board. Every
// square is a button that opens its details; the centre shows whatever the match passes (dice,
// last card, pot). Tokens are drawn at their displayed square (`spots`, see ./playback) and hop in
// on every step; houses pop up when built (keyframes in ./TyphuStyles).
import { memo, type ReactNode } from 'react'
import { BOARD, GROUP_COLORS, isBuyable } from '../../../shared/games/typhu/board'
import type { TyphuState } from '../../../shared/games/typhu/types'
import { cx } from '../../lib/cx'
import { cellOf, money, sideOf, squareIcon, textOn, type PlayerInfo } from './model'
import type { ShownSpot } from './playback'

const BAND: Record<string, string> = {
  bottom: 'inset-x-0 top-0 h-[22%]',
  top: 'inset-x-0 bottom-0 h-[22%]',
  left: 'inset-y-0 right-0 w-[22%]',
  right: 'inset-y-0 left-0 w-[22%]',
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
    <div className="grid h-full w-full grid-cols-11 grid-rows-11 gap-px bg-[#0f3d2a]">
      {BOARD.map((sq, square) => {
        const { row, col } = cellOf(square)
        const deed = state.deeds[square]
        const owner = deed?.owner ? infos.find((i) => i.player.username === deed.owner) : undefined
        const side = sideOf(square)
        const here = infos.filter((i) => !i.player.bankrupt && squareOf(i) === square)
        const group = sq.kind === 'lot' ? GROUP_COLORS[sq.group] : null
        return (
          <button
            key={square}
            type="button"
            onClick={() => onSelect(square)}
            aria-label={`${sq.name}${owner ? `, chủ: ${owner.name}` : ''}${here.length ? `, có ${here.map((h) => h.name).join(', ')}` : ''}`}
            aria-pressed={selected === square}
            className="relative overflow-hidden bg-[#f4efdf] text-[#1d2a22] transition hover:brightness-95 aria-pressed:z-10 aria-pressed:ring-2 aria-pressed:ring-brass-400"
            style={{ gridRow: row + 1, gridColumn: col + 1, boxShadow: owner ? `inset 0 0 0 3px ${owner.color}` : undefined }}
          >
            {group && side !== 'corner' && <span aria-hidden="true" className={`absolute ${BAND[side]}`} style={{ background: group }} />}
            <span className="pointer-events-none absolute inset-[8%] flex flex-col items-center justify-center text-center leading-[1.05]">
              <span aria-hidden="true" className="text-[clamp(8px,1.4vmin,16px)]">{squareIcon(square)}</span>
              <span className="line-clamp-2 text-[clamp(6px,0.95vmin,11px)] font-semibold">{sq.name}</span>
              {isBuyable(sq) && !deed?.owner && <span className="text-[clamp(6px,0.85vmin,10px)] text-[#4a5a50]">{money(sq.price)}</span>}
              {sq.kind === 'tax' && <span className="text-[clamp(6px,0.85vmin,10px)] text-[#4a5a50]">{money(sq.amount)}</span>}
            </span>
            {deed && deed.houses > 0 && (
              <span aria-hidden="true" className="absolute left-0.5 top-0.5 flex gap-px">
                {deed.houses === 5 ? (
                  <span key="hotel" className="typhu-pop size-[clamp(5px,1vmin,10px)] rounded-sm bg-[#c0392b] ring-1 ring-white" />
                ) : (
                  Array.from({ length: deed.houses }, (_, i) => <span key={i} className="typhu-pop size-[clamp(4px,0.8vmin,8px)] rounded-sm bg-[#1f9d55] ring-1 ring-white" />)
                )}
              </span>
            )}
            {deed?.mortgaged && (
              <span aria-hidden="true" className="absolute inset-0 grid place-items-center bg-ink-950/55 text-[clamp(6px,0.9vmin,10px)] font-bold uppercase text-paper-50">
                Cầm cố
              </span>
            )}
            {here.length > 0 && (
              <span className="pointer-events-none absolute inset-x-0 bottom-0.5 flex flex-wrap justify-center gap-px">
                {here.map((h) => {
                  const spot = spots[h.player.username]
                  const active = h.player.username === turnName
                  return (
                    // Keyed by square: every step mounts the token afresh, which plays its hop.
                    <span key={`${h.idx}:${square}`} className={cx(spot?.jump ? 'typhu-drop' : spot?.ms ? 'typhu-hop' : undefined)} style={{ animationDuration: spot?.ms ? `${spot.ms}ms` : undefined }}>
                      <span
                        className={cx('grid size-[clamp(10px,2.1vmin,22px)] place-items-center rounded-full text-[clamp(5px,0.85vmin,9px)] font-bold shadow ring-1 ring-white', active && 'typhu-active')}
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
      <div className="col-span-9 col-start-2 row-span-9 row-start-2 grid place-items-center bg-[radial-gradient(circle,#e4f1e2,#bcd8bf)] p-[3%]">{center}</div>
    </div>
    </div>
  )
})
