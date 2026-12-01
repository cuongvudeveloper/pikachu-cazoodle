import { useEffect, useRef } from 'react'
import type { LudoState } from '../../../shared/games/ludo/types'
import { describeEvent } from './events'
import { CloseIcon } from './icons'

/** Right-side drawer with the recent events (newest at the bottom), closed until toggled. */
export function EventDrawer({ open, onClose, state, nameOf }: { open: boolean; onClose: () => void; state: LudoState; nameOf: (u: string) => string }) {
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (open && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [open, state.moveCount])
  return (
    <aside
      aria-label="Diễn biến ván đấu"
      aria-hidden={!open}
      inert={!open}
      className={`ludo-drawer absolute bottom-0 right-0 top-11 z-30 flex w-80 max-w-[85%] flex-col gap-2 rounded-tl-2xl border-l border-t border-[#5c1f28] bg-[#17060a]/95 p-3 text-[#fbeee6] shadow-2xl backdrop-blur ${open ? 'translate-x-0' : 'pointer-events-none translate-x-full'}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-[#e3b9ad]">Diễn biến</span>
        <button type="button" onClick={onClose} aria-label="Đóng diễn biến" className="grid size-7 place-items-center rounded-full bg-[#3d1218] text-[#fbeee6] hover:bg-[#5c1f28]">
          <CloseIcon size={14} />
        </button>
      </div>
      {state.log.length === 0 ? (
        <p className="rounded-xl bg-black/30 px-3 py-2 text-sm text-[#e3b9ad]/70">Chưa có diễn biến nào. Hãy gieo xúc xắc để bắt đầu!</p>
      ) : (
        <ol ref={list} aria-label="Diễn biến" className="min-h-0 flex-1 space-y-1 overflow-y-auto rounded-xl bg-black/30 px-3 py-2 text-sm leading-relaxed">
          {state.log.map((ev, i) => (
            <li key={`${state.moveCount}-${i}`} className={ev.type === 'capture' ? 'text-rose-300' : ev.type === 'home' || ev.type === 'win' ? 'text-emerald-300' : 'text-[#e3b9ad]'}>
              {describeEvent(ev, nameOf)}
            </li>
          ))}
        </ol>
      )}
    </aside>
  )
}
