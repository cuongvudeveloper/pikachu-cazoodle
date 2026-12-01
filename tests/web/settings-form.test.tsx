import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SettingsForm, hasErrors, validateSettings } from '../../src/web/ui'
import { ludoLikeMeta } from './fixtures'

afterEach(cleanup)

const fields = ludoLikeMeta.fields

describe('validateSettings', () => {
  it('accepts valid values', () => {
    expect(validateSettings(fields, { turnSeconds: 30, extraTurn: true, speed: 'fast' })).toEqual({})
  })

  it('flags out-of-range, off-step, NaN and unknown select values', () => {
    expect(validateSettings(fields, { turnSeconds: 5, extraTurn: true, speed: 'normal' }).turnSeconds).toMatch(/từ 10 đến 60/)
    expect(validateSettings(fields, { turnSeconds: 33, extraTurn: true, speed: 'normal' }).turnSeconds).toMatch(/bội của 5/)
    expect(hasErrors(validateSettings(fields, { turnSeconds: NaN, extraTurn: true, speed: 'normal' }))).toBe(true)
    expect(validateSettings(fields, { turnSeconds: 30, extraTurn: true, speed: 'warp' }).speed).toBeDefined()
  })
})

describe('SettingsForm', () => {
  it('renders every field type with its label', () => {
    render(<SettingsForm fields={fields} values={{ turnSeconds: 30, extraTurn: true, speed: 'normal' }} onChange={() => undefined} />)
    expect(screen.getByLabelText('Thời gian mỗi lượt (giây)')).toBeTruthy()
    expect(screen.getByRole('switch', { name: 'Thêm lượt khi tung 6' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByLabelText('Tốc độ')).toHaveProperty('value', 'normal')
    expect(screen.getByText('Từ 10 đến 60')).toBeTruthy()
  })

  it('emits updated values and shows a validation message', () => {
    const onChange = vi.fn()
    const { rerender } = render(<SettingsForm fields={fields} values={{ turnSeconds: 30, extraTurn: true, speed: 'normal' }} onChange={onChange} />)
    fireEvent.click(screen.getByRole('switch', { name: 'Thêm lượt khi tung 6' }))
    expect(onChange).toHaveBeenCalledWith({ turnSeconds: 30, extraTurn: false, speed: 'normal' })

    rerender(<SettingsForm fields={fields} values={{ turnSeconds: 99, extraTurn: true, speed: 'normal' }} onChange={onChange} />)
    expect(screen.getByRole('alert').textContent).toMatch(/từ 10 đến 60/)
    expect(screen.getByLabelText('Thời gian mỗi lượt (giây)').getAttribute('aria-invalid')).toBe('true')
  })
})
