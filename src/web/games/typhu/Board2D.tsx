// 2D Cờ tỷ phú board: an 11x11 CSS grid. Every square is a button that opens its details; the
// centre shows whatever the match passes (dice, last card, pot).
import { memo, type ReactNode } from 'react'
import { BOARD, GROUP_COLORS, isBuyable } from '../../../shared/games/typhu/board'
import type { TyphuState } from '../../../shared/games/typhu/types'
import { cellOf, money, sideOf, textOn, type PlayerInfo } from './model'

const ICONS: Partial<Record<string, string>> = {
  go: '🏁',
  chance: '❓',
  chest: '🎁',
  tax: '💸',
  jail: '🚔',
  parking: '🅿️',
  gotojail: '👮',
  station: '🚆',
}

function squareIcon(square: number): string {
  const sq = BOARD[square]
  if (sq.kind === 'utility') return square === 12 ? '💡' : '🚰'
  return ICONS[sq.kind] ?? ''
}

const BAND: Record<string, string> = {
  bottom: 'inset-x-0 top-0 h-[22%]',
  top: 'inset-x-0 bottom-0 h-[22%]',
  left: 'inset-y-0 right-0 w-[22%]',
  right: 'inset-y-0 left-0 w-[22%]',
}

interface Board2DProps {
  state: TyphuState
  infos: PlayerInfo[]
  selected: number | null
  onSelect: (square: number) => void
  center: ReactNode
}

export const Board2D = memo(function Board2D({ state, infos, selected, onSelect, center }: Board2DProps) {
  const turnName = state.players[state.turn]?.username
  return (
    <div className="grid aspect-square h-full max-h-full w-auto max-w-full grid-cols-11 grid-rows-11 gap-px rounded-xl border-4 border-[#0f3d2a] bg-[#0f3d2a] shadow-2xl">
      {BOARD.map((sq, square) => {
        const { row, col } = cellOf(square)
        const deed = state.deeds[square]
        const owner = deed?.owner ? infos.find((i) => i.player.username === deed.owner) : undefined
        const side = sideOf(square)
        const here = infos.filter((i) => !i.player.bankrupt && i.player.position === square)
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
                  <span className="size-[clamp(5px,1vmin,10px)] rounded-sm bg-[#c0392b] ring-1 ring-white" />
                ) : (
                  Array.from({ length: deed.houses }, (_, i) => <span key={i} className="size-[clamp(4px,0.8vmin,8px)] rounded-sm bg-[#1f9d55] ring-1 ring-white" />)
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
                {here.map((h) => (
                  <span
                    key={h.idx}
                    className="grid size-[clamp(10px,2.1vmin,22px)] place-items-center rounded-full text-[clamp(5px,0.85vmin,9px)] font-bold shadow ring-1 ring-white"
                    style={{ background: h.color, color: textOn(h.color), outline: h.player.username === turnName ? '2px solid #f5c842' : undefined }}
                  >
                    {h.badge}
                  </span>
                ))}
              </span>
            )}
          </button>
        )
      })}
      <div className="col-span-9 col-start-2 row-span-9 row-start-2 grid place-items-center bg-[#d8ead9] p-[3%]">{center}</div>
    </div>
  )
})
