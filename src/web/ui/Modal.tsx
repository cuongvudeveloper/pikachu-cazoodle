import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../lib/cx'
import { Button } from './Button'
import { XIcon } from './icons'

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** 'drawer' slides in as a bottom sheet on small screens and a side panel on large. */
  variant?: 'dialog' | 'drawer'
  /** When false, Esc and backdrop clicks do nothing (e.g. while saving). */
  dismissible?: boolean
}

/** Accessible modal: portal, aria-modal, focus trap, Esc to close, focus restore, scroll lock. */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  variant = 'dialog',
  dismissible = true,
}: ModalProps) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const descId = useId()
  const closeRef = useRef(onClose)
  const dismissRef = useRef(dismissible)
  useEffect(() => {
    closeRef.current = onClose
    dismissRef.current = dismissible
  })

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const root = panel.current
    const first = root?.querySelector<HTMLElement>('[data-autofocus]') ?? root?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? root)?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Lets global hotkeys (e.g. the Pikachu board) stand down while any dialog is open.
    const count = Number(document.body.dataset.modalCount ?? '0') + 1
    document.body.dataset.modalCount = String(count)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissRef.current) {
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !root) return
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) {
        e.preventDefault()
        return
      }
      const firstEl = items[0]
      const lastEl = items[items.length - 1]
      const active = document.activeElement
      if (!active || !root.contains(active)) {
        // Focus escaped the dialog: pull it back in.
        e.preventDefault()
        ;(e.shiftKey ? lastEl : firstEl).focus()
        return
      }
      if (e.shiftKey && (active === firstEl || active === root)) {
        e.preventDefault()
        lastEl.focus()
      } else if (!e.shiftKey && active === lastEl) {
        e.preventDefault()
        firstEl.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      const left = Math.max(0, Number(document.body.dataset.modalCount ?? '1') - 1)
      if (left === 0) delete document.body.dataset.modalCount
      else document.body.dataset.modalCount = String(left)
      previous?.focus?.()
    }
  }, [open])

  if (!open) return null
  const drawer = variant === 'drawer'
  return createPortal(
    <div className={cx('fixed inset-0 z-50 flex', drawer ? 'items-end lg:items-stretch lg:justify-end' : 'items-end justify-center sm:items-center sm:p-4')}>
      <div
        className="absolute inset-0 animate-fade-in bg-ink-950/75 backdrop-blur-sm"
        onClick={() => dismissible && onClose()}
        aria-hidden="true"
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cx(
          'relative flex max-h-[92dvh] w-full flex-col border border-ink-600 bg-ink-850 shadow-float focus:outline-none',
          drawer
            ? 'animate-sheet-in rounded-t-sheet lg:max-h-none lg:w-[26rem] lg:rounded-none lg:border-y-0 lg:border-r-0'
            : cx('animate-pop-in rounded-t-sheet sm:rounded-card', size === 'sm' ? 'sm:max-w-sm' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg'),
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-ink-700 px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-xl font-semibold text-paper-50">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-0.5 text-sm text-paper-300">
                {description}
              </p>
            )}
          </div>
          <Button variant="ghost" size="sm" aria-label="Đóng" onClick={onClose} disabled={!dismissible} className="-mr-2 px-2">
            <XIcon size={18} />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-ink-700 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Xác nhận',
  tone = 'danger',
  loading,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean
  title: string
  description?: string
  confirmLabel?: string
  tone?: 'danger' | 'primary'
  loading?: boolean
  onConfirm: () => void
  onClose: () => void
  children?: ReactNode
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      dismissible={!loading}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Hủy
          </Button>
          <Button variant={tone} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children ?? null}
    </Modal>
  )
}
