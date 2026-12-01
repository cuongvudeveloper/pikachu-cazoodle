import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Button, Modal } from '../../src/web/ui'

afterEach(cleanup)

describe('Button', () => {
  it('is disabled and aria-busy while loading, and does not fire clicks', () => {
    const onClick = vi.fn()
    render(<Button loading onClick={onClick}>Lưu</Button>)
    const btn = screen.getByRole('button', { name: 'Lưu' }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    expect(btn.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(btn)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('defaults to type=button so it never submits forms by accident', () => {
    render(<Button>Ok</Button>)
    expect(screen.getByRole('button', { name: 'Ok' }).getAttribute('type')).toBe('button')
  })
})

function Harness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Mở</button>
      <Modal
        open={open}
        onClose={() => {
          onClose?.()
          setOpen(false)
        }}
        title="Hộp thoại thử"
        footer={<button>Xác nhận</button>}
      >
        <input aria-label="Ô nhập" />
      </Modal>
    </>
  )
}

describe('Modal', () => {
  it('exposes dialog semantics with an accessible name', () => {
    render(<Harness />)
    fireEvent.click(screen.getByText('Mở'))
    const dlg = screen.getByRole('dialog', { name: 'Hộp thoại thử' })
    expect(dlg.getAttribute('aria-modal')).toBe('true')
  })

  it('moves focus inside, traps Tab, closes on Escape and restores focus', () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    const opener = screen.getByText('Mở')
    opener.focus()
    fireEvent.click(opener)

    const dlg = screen.getByRole('dialog')
    expect(dlg.contains(document.activeElement)).toBe(true)

    // Tab from the last focusable wraps to the first.
    const confirm = screen.getByText('Xác nhận')
    confirm.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(dlg.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(confirm)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })
})
