import { useEffect, useRef, useState } from 'react'
import type { DirectMessage, UserPublic } from '../../../shared/api'
import { parseGifMessage } from '../../../shared/giphy'
import { api } from '../../lib/api'
import { cx } from '../../lib/cx'
import { errorMessage } from '../../lib/errors'
import { usePolling } from '../../lib/usePolling'
import { CHAT_MAX } from '../../lib/validation'
import { IconButton, Spinner } from '../../ui'
import { SendIcon } from '../../ui/icons'
import { useSocial } from './SocialProvider'

function merge(prev: DirectMessage[], incoming: DirectMessage[]): DirectMessage[] {
  const seen = new Set(prev.map((m) => m.id))
  const fresh = incoming.filter((m) => !seen.has(m.id))
  return fresh.length ? [...prev, ...fresh].sort((a, b) => a.id - b.id).slice(-300) : prev
}

const time = (ts: number) => new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

/** One conversation: incremental polling, marks the peer's messages read while open. Rendered as text nodes only. */
export function DmThread({ peer }: { peer: UserPublic }) {
  const { refreshPresence } = useSocial()
  const [messages, setMessages] = useState<DirectMessage[]>([])
  const lastId = useRef(0)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  // A read is owed on open and whenever a peer message arrives; it is only sent while the tab is visible.
  const readOwed = useRef(true)

  const poll = usePolling(
    async (signal) => {
      const res = await api.dmThread(peer.id, lastId.current || undefined, { signal })
      if (res.messages.length) {
        lastId.current = Math.max(lastId.current, ...res.messages.map((m) => m.id))
        setMessages((prev) => merge(prev, res.messages))
      }
      if (res.messages.some((m) => m.fromId === peer.id)) readOwed.current = true
      if (readOwed.current && document.visibilityState === 'visible') {
        readOwed.current = false
        void api.dmRead(peer.id, lastId.current || undefined).then(refreshPresence, () => {
          readOwed.current = true
        })
      }
      return res.messages.length
    },
    2500,
    { key: `dm${peer.id}` }, // paused while hidden; resumes with an immediate fetch that settles any owed read
  )

  useEffect(() => {
    const el = listRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const send = async () => {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    setSendError(null)
    try {
      const res = await api.dmSend(peer.id, { text: body })
      // The poll owns the cursor: advancing it here could skip a peer message sent just before ours.
      stick.current = true
      setMessages((prev) => merge(prev, [res.message]))
      setText('')
    } catch (err) {
      setSendError(errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <div
        ref={listRef}
        onScroll={() => {
          const el = listRef.current
          if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
        className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3"
        role="log"
        aria-live="polite"
      >
        {poll.loading && messages.length === 0 ? (
          <div className="grid place-items-center py-8 text-paper-400"><Spinner label="Đang tải tin nhắn" /></div>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-sm text-paper-400">Chưa có tin nhắn nào. Nhắn một câu chào cho {peer.displayName}!</p>
        ) : (
          messages.map((m) => {
            const mine = m.fromId !== peer.id
            const gif = parseGifMessage(m.text)
            return (
              <div key={m.id} className={cx('flex flex-col', mine ? 'items-end' : 'items-start')}>
                {gif ? (
                  <img src={gif} alt="GIF" loading="lazy" referrerPolicy="no-referrer" className="max-h-40 max-w-[80%] rounded-card" />
                ) : (
                  <p className={cx('max-w-[85%] rounded-card px-3 py-1.5 text-sm break-words whitespace-pre-wrap', mine ? 'bg-brass-400/20 text-paper-50' : 'bg-ink-700 text-paper-100')}>
                    {m.text}
                  </p>
                )}
                <span className="mt-0.5 text-[11px] text-paper-400">{time(m.createdAt)}</span>
              </div>
            )
          })
        )}
      </div>
      <form
        className="border-t border-ink-700 p-2.5"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        {sendError && (
          <p role="alert" className="mb-1.5 text-xs text-lacquer-400">
            {sendError}
          </p>
        )}
        <div className="flex items-center gap-2">
          <label htmlFor={`dm-input-${peer.id}`} className="sr-only">
            Tin nhắn cho {peer.displayName}
          </label>
          <input
            id={`dm-input-${peer.id}`}
            value={text}
            maxLength={CHAT_MAX}
            autoComplete="off"
            placeholder="Nhắn gì đó..."
            onChange={(e) => setText(e.target.value)}
            className="h-10 min-w-0 flex-1 rounded-control border border-ink-600 bg-ink-900 px-3 text-sm text-paper-50 placeholder:text-paper-400 focus:border-brass-400 focus:outline-none"
          />
          <IconButton type="submit" label="Gửi tin nhắn" disabled={!text.trim() || sending} className="bg-brass-400 text-ink-950 hover:bg-brass-300 hover:text-ink-950">
            {sending ? <Spinner size={16} /> : <SendIcon size={18} />}
          </IconButton>
        </div>
      </form>
    </>
  )
}
