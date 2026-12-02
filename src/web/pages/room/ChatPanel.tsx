import { parseGifMessage } from '../../../shared/giphy'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChatMessage } from '../../../shared/api'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { cx } from '../../lib/cx'
import { errorMessage, isErrorCode } from '../../lib/errors'
import { usePolling } from '../../lib/usePolling'
import { CHAT_MAX } from '../../lib/validation'
import { Avatar, IconButton, Spinner } from '../../ui'
import { ChatIcon, SendIcon, XIcon } from '../../ui/icons'
import { EmojiPicker } from './EmojiPicker'
import { GifPicker } from './GifPicker'

const EMOJI_ONLY_RE = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|\s){1,8}$/u

type Panel = 'gif' | 'emoji' | null

function merge(prev: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const seen = new Set(prev.map((m) => m.id))
  const fresh = incoming.filter((m) => !seen.has(m.id))
  return fresh.length ? [...prev, ...fresh].sort((a, b) => a.id - b.id).slice(-300) : prev
}

function time(ts: number): string {
  return new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
}

/**
 * Room chat. Messages render as React text nodes only (never as HTML). `onClose` adds a close button to the header.
 * `newestId` is the newest message id reported by the room poll: once the history is loaded, a chat poll is
 * skipped (no request) while nothing newer exists, and a higher `newestId` fetches at once. Leave it undefined
 * (e.g. in a finished room) to poll the chat on its own cadence.
 */
export function ChatPanel({
  roomId,
  canPost,
  className,
  onClose,
  newestId,
}: {
  roomId: number
  canPost: boolean
  className?: string
  onClose?: () => void
  newestId?: number
}) {
  const { user } = useAuth()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const lastId = useRef(0)
  const loaded = useRef(false)
  const newestRef = useRef(newestId)
  useEffect(() => {
    newestRef.current = newestId
  }, [newestId])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  // The server answers 410 room_finished once the room is over: chat is then closed, not broken.
  const [closed, setClosed] = useState(false)
  const [panel, setPanel] = useState<Panel>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const composerRef = useRef<HTMLFormElement>(null)

  const poll = usePolling(
    async (signal) => {
      // The room poll already says nothing newer exists: skip the request entirely.
      if (loaded.current && newestRef.current !== undefined && newestRef.current <= lastId.current) return 0
      let res: Awaited<ReturnType<typeof api.chat>>
      try {
        res = await api.chat(roomId, lastId.current || undefined, { signal })
      } catch (err) {
        if (isErrorCode(err, 'room_finished')) {
          setClosed(true)
          return 0
        }
        throw err
      }
      loaded.current = true
      if (res.messages.length) {
        lastId.current = Math.max(lastId.current, ...res.messages.map((m) => m.id))
        setMessages((prev) => merge(prev, res.messages))
      }
      return res.messages.length
    },
    2500,
    { key: `chat${roomId}`, enabled: canPost && !closed, hiddenIntervalMs: 15_000 },
  )

  // The room poll saw a newer message: fetch it now instead of waiting for the next chat tick.
  const { refresh } = poll
  useEffect(() => {
    if (loaded.current && newestId !== undefined && newestId > lastId.current) void refresh()
  }, [newestId, refresh])

  useEffect(() => {
    const el = listRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const onScroll = useCallback(() => {
    const el = listRef.current
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
  }, [])

  // Close the pickers on outside click or Escape.
  useEffect(() => {
    if (!panel) return
    const onDown = (e: MouseEvent) => {
      if (composerRef.current && !composerRef.current.contains(e.target as Node)) setPanel(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanel(null)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [panel])

  // Grow the composer with its content (capped by max-h, then it scrolls).
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [text])

  const insertEmoji = (emoji: string) => {
    const el = inputRef.current
    const start = el?.selectionStart ?? text.length
    const end = el?.selectionEnd ?? text.length
    const next = text.slice(0, start) + emoji + text.slice(end)
    // The server counts UTF-16 units (String.length), same as maxLength and the counter here.
    if (next.length > CHAT_MAX) return
    setText(next)
    const caret = start + emoji.length
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(caret, caret)
    })
    // Synchronous fallback so the caret is right before the next paint too.
    if (el) {
      el.value = next
      el.setSelectionRange(caret, caret)
    }
  }

  const send = async (override?: string) => {
    const body = (override ?? text).trim()
    if (!body || sending) return
    setPanel(null)
    setSending(true)
    setSendError(null)
    try {
      const res = await api.postChat(roomId, { text: body })
      lastId.current = Math.max(lastId.current, res.message.id)
      stick.current = true
      setMessages((prev) => merge(prev, [res.message]))
      if (override === undefined) setText('')
    } catch (err) {
      if (isErrorCode(err, 'room_finished')) setClosed(true)
      else setSendError(errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  const offline = !closed && poll.failures > 0
  return (
    <section aria-label="Trò chuyện trong phòng" className={cx('flex min-h-0 flex-col rounded-card border border-ink-700 bg-ink-850', className)}>
      <header className="flex items-center gap-2 border-b border-ink-700 px-4 py-3">
        <ChatIcon size={18} className="text-brass-400" />
        <h2 className="font-display text-base font-semibold text-paper-50">Trò chuyện</h2>
        {offline && <span className="ml-auto text-xs text-amber-400">Mất kết nối...</span>}
        {onClose && (
          <IconButton label="Đóng trò chuyện" size="sm" className={cx('-my-1 -mr-2', !offline && 'ml-auto')} onClick={onClose}>
            <XIcon size={16} />
          </IconButton>
        )}
      </header>
      <div ref={listRef} onScroll={onScroll} className="min-h-40 flex-1 space-y-3 overflow-y-auto px-4 py-3" role="log" aria-live="polite">
        {!canPost ? (
          <p className="py-8 text-center text-sm text-paper-400">Vào phòng để xem và gửi tin nhắn.</p>
        ) : poll.loading && !closed && messages.length === 0 ? (
          <div className="grid place-items-center py-8 text-paper-400"><Spinner label="Đang tải tin nhắn" /></div>
        ) : messages.length === 0 && closed ? (
          <p className="py-8 text-center text-sm text-paper-400">Phòng này không có tin nhắn nào.</p>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-sm text-paper-400">Chưa có tin nhắn nào. Chào mọi người một câu nhé!</p>
        ) : (
          messages.map((m) => {
            const mine = m.user.id === user?.id
            return (
              <div key={m.id} className={cx('flex gap-2.5', mine && 'flex-row-reverse')}>
                <Avatar user={m.user} size="sm" />
                <div className={cx('max-w-[80%] min-w-0', mine && 'text-right')}>
                  <p className="text-xs text-paper-400">
                    <span className="font-semibold text-paper-200">{mine ? 'Bạn' : m.user.displayName}</span> {time(m.createdAt)}
                  </p>
                  {(() => {
                    const gif = parseGifMessage(m.text)
                    if (gif) return <img src={gif} alt="GIF" loading="lazy" referrerPolicy="no-referrer" className="mt-0.5 inline-block max-h-40 max-w-full rounded-card" />
                    return (
                      <p className={cx('mt-0.5 inline-block rounded-card px-3 py-1.5 text-left break-words whitespace-pre-wrap', EMOJI_ONLY_RE.test(m.text) ? 'text-2xl' : 'text-sm', mine ? 'bg-brass-400/20 text-paper-50' : 'bg-ink-700 text-paper-100')}>
                        {m.text}
                      </p>
                    )
                  })()}
                </div>
              </div>
            )
          })
        )}
      </div>
      {canPost && closed && (
        <p role="status" className="border-t border-ink-700 p-3 text-center text-xs text-paper-400">
          Phòng đã kết thúc nên trò chuyện đã đóng.
        </p>
      )}
      {canPost && !closed && (
        <form
          ref={composerRef}
          className="border-t border-ink-700 p-3"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          {sendError && (
            <p role="alert" className="mb-2 text-xs text-lacquer-400">
              {sendError}
            </p>
          )}
          {panel && (
            <div className="mb-2">
              {panel === 'gif' ? <GifPicker onPick={(url) => void send(`gif:${url}`)} /> : <EmojiPicker onPick={insertEmoji} />}
            </div>
          )}
          {/* full-width composer, actions underneath */}
          <label htmlFor={`chat-input-${roomId}`} className="sr-only">
            Tin nhắn
          </label>
          <textarea
            ref={inputRef}
            id={`chat-input-${roomId}`}
            value={text}
            rows={1}
            maxLength={CHAT_MAX}
            autoComplete="off"
            placeholder="Nhắn gì đó… (Shift+Enter để xuống dòng)"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends, Shift+Enter breaks the line; never while an IME (Telex/VNI) is composing.
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              if (text.trim() && !sending) void send()
            }}
            className="max-h-28 min-h-10 block w-full resize-none rounded-control border border-ink-600 bg-ink-900 px-3 py-2 text-sm leading-5 text-paper-50 placeholder:text-paper-400 focus:border-brass-400 focus:outline-none"
          />
          <div className="mt-2 flex items-center gap-1">
            <button
              type="button"
              aria-label="Chọn biểu tượng cảm xúc"
              aria-expanded={panel === 'emoji'}
              onClick={() => setPanel((p) => (p === 'emoji' ? null : 'emoji'))}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-control text-lg hover:bg-ink-700"
            >
              <span aria-hidden="true">😀</span>
            </button>
            <button
              type="button"
              aria-label="Chọn GIF"
              aria-expanded={panel === 'gif'}
              onClick={() => setPanel((p) => (p === 'gif' ? null : 'gif'))}
              className="h-10 shrink-0 rounded-control px-2 text-xs font-bold tracking-wide text-paper-200 hover:bg-ink-700"
            >
              GIF
            </button>
            <span className="ml-auto pr-1 text-xs text-paper-400" aria-live="polite">
              {text.length > CHAT_MAX - 60 ? `${text.length}/${CHAT_MAX}` : ''}
            </span>
            <IconButton type="submit" label="Gửi tin nhắn" disabled={!text.trim() || sending} className="bg-brass-400 text-ink-950 hover:bg-brass-300 hover:text-ink-950">
              {sending ? <Spinner size={16} /> : <SendIcon size={18} />}
            </IconButton>
          </div>
        </form>
      )}
    </section>
  )
}
