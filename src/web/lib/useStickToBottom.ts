import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

/** How close (px) to the bottom still counts as "at the bottom". */
const NEAR_BOTTOM = 60

/**
 * Chat-list scrolling. Every new message (a change of `newestId`, the newest message's id) scrolls the list to the
 * bottom, wherever the reader was. Images that finish loading later (GIFs) keep the bottom in view only while the
 * reader is still there, so reading the history is not interrupted by a late image.
 * Wire `ref` and `onScroll` onto the scrollable element.
 */
export function useStickToBottom(newestId: number | undefined) {
  const ref = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || newestId === undefined) return
    stick.current = true
    el.scrollTop = el.scrollHeight
  }, [newestId])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // `load` does not bubble: listen in the capture phase to catch every image in the list.
    const onLoad = () => {
      if (stick.current) el.scrollTop = el.scrollHeight
    }
    el.addEventListener('load', onLoad, true)
    return () => el.removeEventListener('load', onLoad, true)
  }, [])

  const onScroll = useCallback(() => {
    const el = ref.current
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM
  }, [])

  return { ref, onScroll }
}
