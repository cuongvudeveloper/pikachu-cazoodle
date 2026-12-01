// 2D / 3D switch for the Ludo header, persisted in localStorage under `ludo:view`.
import { useCallback, useSyncExternalStore } from 'react'

export type LudoView = '2d' | '3d'
const KEY = 'ludo:view'
const listeners = new Set<() => void>()

/** True when the browser can create a WebGL context (checked once). */
let webgl: boolean | null = null
export function webglAvailable(): boolean {
  if (webgl === null) {
    try {
      const canvas = document.createElement('canvas')
      webgl = Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
    } catch {
      webgl = false
    }
  }
  return webgl
}

function read(): LudoView {
  try {
    return localStorage.getItem(KEY) === '3d' ? '3d' : '2d'
  } catch {
    return '2d'
  }
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  window.addEventListener('storage', fn)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', fn)
  }
}

/** Current view and a setter; every consumer stays in sync. Falls back to 2D without WebGL. */
export function useLudoView(): { view: LudoView; setView: (v: LudoView) => void; canUse3d: boolean } {
  const stored = useSyncExternalStore(subscribe, read, () => '2d' as LudoView)
  const canUse3d = typeof document !== 'undefined' && webglAvailable()
  const setView = useCallback((v: LudoView) => {
    try {
      localStorage.setItem(KEY, v)
    } catch {
      /* storage unavailable: keep the choice for this tab only via listeners */
    }
    listeners.forEach((fn) => fn())
  }, [])
  return { view: canUse3d ? stored : '2d', setView, canUse3d }
}

const BTN = 'inline-flex h-8 items-center rounded-full px-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40'

export function ViewToggle() {
  const { view, setView, canUse3d } = useLudoView()
  return (
    <div role="group" aria-label="Chế độ xem bàn cờ" className="inline-flex rounded-full bg-[#3d1218]/90 p-0.5">
      {(['2d', '3d'] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          disabled={v === '3d' && !canUse3d}
          title={v === '3d' && !canUse3d ? 'Trình duyệt này không hỗ trợ WebGL' : `Xem bàn cờ ${v.toUpperCase()}`}
          onClick={() => setView(v)}
          className={`${BTN} ${view === v ? 'bg-[#f5c842] text-[#2b2418]' : 'text-[#fbeee6] hover:bg-[#5c1f28]'}`}
        >
          {v.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
