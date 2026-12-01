import type { UserPublic } from '../../shared/api'
import { cx } from '../lib/cx'
import { initials } from '../lib/format'

const SIZES = { xs: 'size-6 text-[10px]', sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-16 text-xl', xl: 'size-24 text-3xl' }

/** Luminance-based text colour so initials stay readable on any avatarColor. */
function textOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#0d1020'
  const n = parseInt(m[1], 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.6 ? '#0d1020' : '#f8f3e8'
}

export interface AvatarProps {
  user: Pick<UserPublic, 'displayName' | 'avatarColor'> | { displayName: string; avatarColor: string }
  size?: keyof typeof SIZES
  className?: string
  online?: boolean
}

export function Avatar({ user, size = 'md', className, online }: AvatarProps) {
  return (
    <span className={cx('relative inline-flex shrink-0', className)}>
      <span
        aria-hidden="true"
        className={cx('inline-grid place-items-center rounded-full font-bold ring-2 ring-ink-900', SIZES[size])}
        style={{ backgroundColor: user.avatarColor, color: textOn(user.avatarColor) }}
      >
        {initials(user.displayName)}
      </span>
      {online !== undefined && (
        <span
          role="img"
          aria-label={online ? 'Đang trực tuyến' : 'Ngoại tuyến'}
          className={cx(
            'absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-ink-900',
            online ? 'bg-jade-400' : 'bg-ink-500',
          )}
        />
      )}
    </span>
  )
}
