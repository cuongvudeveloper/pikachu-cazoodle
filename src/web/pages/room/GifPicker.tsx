import { useEffect, useState } from 'react'
import type { GiphyGif } from '../../../shared/api'
import { api } from '../../lib/api'
import { errorMessage, isAbortError, isErrorCode } from '../../lib/errors'
import { Spinner } from '../../ui'

/** Search box + grid of previews; trending on open. Picking a GIF calls `onPick(url)`. */
export function GifPicker({ onPick }: { onPick: (url: string) => void }) {
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [gifs, setGifs] = useState<GiphyGif[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notConfigured, setNotConfigured] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 350)
    return () => clearTimeout(t)
  }, [q])

  useEffect(() => {
    const ctrl = new AbortController()
    setGifs(null)
    setError(null)
    api
      .giphy(debounced, 0, { signal: ctrl.signal })
      .then((res) => setGifs(res.gifs))
      .catch((err: unknown) => {
        if (isAbortError(err)) return
        if (isErrorCode(err, 'giphy_not_configured')) setNotConfigured(true)
        else setError(errorMessage(err))
      })
    return () => ctrl.abort()
  }, [debounced])

  return (
    <div role="group" aria-label="Chọn GIF" className="rounded-card border border-ink-700 bg-ink-900 p-2">
      <input
        value={q}
        maxLength={50}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Tìm GIF"
        placeholder="Tìm GIF…"
        className="mb-2 h-9 w-full rounded-control border border-ink-600 bg-ink-850 px-3 text-sm text-paper-50 placeholder:text-paper-400 focus:border-brass-400 focus:outline-none"
      />
      <div className="max-h-48 overflow-y-auto">
        {notConfigured ? (
          <p className="py-4 text-center text-sm text-paper-400">Tính năng GIF chưa được bật.</p>
        ) : error ? (
          <p role="alert" className="py-4 text-center text-sm text-lacquer-400">{error}</p>
        ) : gifs === null ? (
          <div className="grid place-items-center py-4 text-paper-400"><Spinner label="Đang tải GIF" /></div>
        ) : gifs.length === 0 ? (
          <p className="py-4 text-center text-sm text-paper-400">Không tìm thấy GIF nào.</p>
        ) : (
          <div className="grid grid-cols-3 gap-1">
            {gifs.map((g) => (
              <button key={g.id} type="button" onClick={() => onPick(g.url)} aria-label="Gửi GIF này" className="overflow-hidden rounded-control bg-ink-800 hover:ring-2 hover:ring-brass-400">
                <img src={g.preview} alt="GIF" loading="lazy" className="h-20 w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
