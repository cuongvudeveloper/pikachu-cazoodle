import type { RoomMember } from '../../../shared/api'
import { cx } from '../../lib/cx'
import type { VoiceControls } from '../../lib/voice'
import { Avatar, Button, IconButton, Spinner } from '../../ui'
import { HeadsetIcon, MicIcon, MicOffIcon, SpeakerIcon, SpeakerOffIcon } from '../../ui/icons'

/** Mic on/off for the caller; shared by the panel and the compact buttons in match toolbars. */
export function MicToggle({ voice, className, size = 'md' }: { voice: VoiceControls; className?: string; size?: 'sm' | 'md' }) {
  const label = voice.micOn ? 'Tắt mic' : 'Bật mic'
  return (
    <IconButton label={label} aria-pressed={voice.micOn} size={size} className={cx(!voice.micOn && 'text-lacquer-400', className)} onClick={voice.toggleMic}>
      {voice.micOn ? <MicIcon size={size === 'sm' ? 16 : 18} /> : <MicOffIcon size={size === 'sm' ? 16 : 18} />}
    </IconButton>
  )
}

/**
 * Room voice: join/leave, own mic, and a per-person mute that only silences them on this device.
 * Sits next to the room chat.
 */
export function VoicePanel({ voice, members, myUserId, className }: { voice: VoiceControls; members: RoomMember[]; myUserId: number | null; className?: string }) {
  const byId = new Map(members.map((m) => [m.user.id, m.user]))
  const people = voice.participants.filter((p) => byId.has(p.userId))
  const anyBlocked = people.some((p) => p.userId !== myUserId && !voice.connected.has(p.userId) && voice.issues.get(p.userId) === 'blocked')

  return (
    <section aria-label="Trò chuyện thoại" className={cx('rounded-card border border-ink-700 bg-ink-850', className)}>
      <header className="flex items-center gap-2 px-4 py-2.5">
        <HeadsetIcon size={18} className="text-brass-400" />
        <h2 className="font-display text-base font-semibold text-paper-50">Thoại</h2>
        {voice.joined && <span className="text-xs text-paper-400">{people.length} người</span>}
        <div className="ml-auto flex items-center gap-1">
          {voice.joined ? (
            <>
              <MicToggle voice={voice} size="sm" />
              <Button variant="ghost" size="sm" onClick={voice.leave}>
                Rời thoại
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => void voice.join()} disabled={!voice.supported || voice.joining || myUserId === null} iconLeft={voice.joining ? <Spinner size={14} /> : <HeadsetIcon size={16} />}>
              Vào thoại
            </Button>
          )}
        </div>
      </header>
      {!voice.supported && <p className="border-t border-ink-700 px-4 py-2 text-xs text-paper-400">Trình duyệt này không hỗ trợ trò chuyện thoại.</p>}
      {voice.joined && voice.micBlocked && (
        <p role="status" className="border-t border-ink-700 px-4 py-2 text-xs text-amber-400">
          Không mở được micro (chưa cho phép hoặc không có thiết bị). Bạn vẫn nghe được mọi người.
        </p>
      )}
      {voice.joined && voice.stunOk === false && (
        <p role="status" className="border-t border-ink-700 px-4 py-2 text-xs text-amber-400">
          Mạng của bạn chặn kết nối thoại trực tiếp (không lấy được địa chỉ STUN). Thử đổi sang mạng khác, ví dụ 4G.
        </p>
      )}
      {voice.joined && voice.stunOk !== false && anyBlocked && (
        <p role="status" className="border-t border-ink-700 px-4 py-2 text-xs text-amber-400">
          Đã trao đổi tín hiệu nhưng mạng giữa hai bên chặn kết nối trực tiếp (NAT/tường lửa).
        </p>
      )}
      {voice.joined && (
        <ul className="max-h-40 space-y-1 overflow-y-auto border-t border-ink-700 px-2 py-2">
          {people.length === 0 && <li className="px-2 py-1 text-xs text-paper-400">Đang kết nối…</li>}
          {people.map((p) => {
            const user = byId.get(p.userId)!
            const me = p.userId === myUserId
            const mutedByMe = voice.mutedPeers.has(p.userId)
            const linking = !me && !voice.connected.has(p.userId)
            const issue = linking ? voice.issues.get(p.userId) : undefined
            return (
              <li key={p.userId} className="flex items-center gap-2 rounded-control px-2 py-1">
                <Avatar user={user} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm text-paper-100">
                  {me ? 'Bạn' : user.displayName}
                  {linking && (
                    <span className={cx('ml-1.5 text-xs', issue ? 'text-amber-400' : 'text-paper-400')}>
                      {issue === 'blocked' ? 'mạng chặn, đang thử lại…' : issue === 'no_answer' ? 'không nhận được phản hồi, đang thử lại…' : 'đang kết nối…'}
                    </span>
                  )}
                </span>
                {p.micOn ? (
                  <MicIcon size={16} className="text-paper-300" aria-label="Đang bật mic" role="img" aria-hidden={false} />
                ) : (
                  <MicOffIcon size={16} className="text-lacquer-400" aria-label="Đã tắt mic" role="img" aria-hidden={false} />
                )}
                {!me && (
                  <IconButton
                    size="sm"
                    label={mutedByMe ? `Bật tiếng ${user.displayName}` : `Tắt tiếng ${user.displayName}`}
                    aria-pressed={mutedByMe}
                    className={cx(mutedByMe && 'text-lacquer-400')}
                    onClick={() => voice.togglePeer(p.userId)}
                  >
                    {mutedByMe ? <SpeakerOffIcon size={16} /> : <SpeakerIcon size={16} />}
                  </IconButton>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
