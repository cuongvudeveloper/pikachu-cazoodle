import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cx } from '../lib/cx'
import { errorMessage } from '../lib/errors'
import { CheckIcon, InfoIcon, WarningIcon, XIcon } from './icons'

type ToastTone = 'success' | 'error' | 'info'
interface ToastItem {
  id: number
  tone: ToastTone
  text: string
}

interface ToastApi {
  success: (text: string) => void
  error: (text: string) => void
  info: (text: string) => void
  /** Shows the Vietnamese message for any thrown value. */
  fromError: (err: unknown) => void
}

const ToastContext = createContext<ToastApi | null>(null)

const TONE: Record<ToastTone, { icon: ReactNode; ring: string }> = {
  success: { icon: <CheckIcon size={18} className="text-jade-400" />, ring: 'border-jade-500/40' },
  error: { icon: <WarningIcon size={18} className="text-lacquer-400" />, ring: 'border-lacquer-500/50' },
  info: { icon: <InfoIcon size={18} className="text-brass-400" />, ring: 'border-brass-500/40' },
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(1)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())

  useEffect(() => {
    const set = timers.current
    return () => {
      set.forEach(clearTimeout)
      set.clear()
    }
  }, [])

  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), [])
  const push = useCallback(
    (tone: ToastTone, text: string) => {
      const id = nextId.current++
      setItems((l) => [...l.slice(-3), { id, tone, text }])
      const timer = setTimeout(() => {
        timers.current.delete(timer)
        dismiss(id)
      }, tone === 'error' ? 6000 : 4000)
      timers.current.add(timer)
    },
    [dismiss],
  )

  const api = useMemo<ToastApi>(
    () => ({
      success: (t) => push('success', t),
      error: (t) => push('error', t),
      info: (t) => push('info', t),
      fromError: (e) => push('error', errorMessage(e)),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end"
      >
        {items.map((t) => (
          <ToastView key={t.id} item={t} onClose={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function ToastView({ item, onClose }: { item: ToastItem; onClose: () => void }) {
  return (
    <div
      role={item.tone === 'error' ? 'alert' : 'status'}
      className={cx(
        'pointer-events-auto flex w-full max-w-sm animate-pop-in items-start gap-3 rounded-card border bg-ink-800 px-4 py-3 text-sm text-paper-50 shadow-float',
        TONE[item.tone].ring,
      )}
    >
      <span className="mt-0.5">{TONE[item.tone].icon}</span>
      <p className="min-w-0 flex-1">{item.text}</p>
      <button type="button" aria-label="Đóng thông báo" onClick={onClose} className="text-paper-400 hover:text-paper-50">
        <XIcon size={16} />
      </button>
    </div>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}
