import { useAuth } from '../../lib/auth'
import { cx } from '../../lib/cx'
import { IconButton } from '../../ui'
import { ChatIcon } from '../../ui/icons'
import { CountBadge } from './CountBadge'
import { useSocial } from './SocialProvider'

/** Nav icon that toggles the DM dock; the badge is the total unread count. */
export function DmButton({ className }: { className?: string }) {
  const { user } = useAuth()
  const { unreadDm, dmOpen, toggleDm } = useSocial()
  if (!user) return null
  return (
    <div className="relative">
      <IconButton
        label={unreadDm > 0 ? `Tin nhắn riêng (${unreadDm} chưa đọc)` : 'Tin nhắn riêng'}
        aria-pressed={dmOpen}
        className={cx(className, dmOpen && 'bg-ink-700 text-brass-300')}
        onClick={toggleDm}
      >
        <ChatIcon size={20} />
      </IconButton>
      <CountBadge count={unreadDm} />
    </div>
  )
}
