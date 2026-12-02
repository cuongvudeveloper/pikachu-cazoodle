import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Avatar } from '../../src/web/ui'

afterEach(cleanup)

describe('Avatar', () => {
  it('shows initials when the user has no picture', () => {
    const { container } = render(<Avatar user={{ displayName: 'Lan Anh', avatarColor: '#112233', avatarUrl: null }} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('LA')
  })

  it('shows the uploaded picture and falls back to initials when it fails to load', () => {
    const { container } = render(<Avatar user={{ displayName: 'Lan Anh', avatarColor: '#112233', avatarUrl: '/api/avatars/7?v=1' }} />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe('/api/avatars/7?v=1')
    fireEvent.error(img)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('LA')
  })
})
