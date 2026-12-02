import { useEffect, useState } from 'react'

export interface ChatUnreadState {
  /** Newest chat id already accounted for; null until the first observation. */
  seen: number | null
  unread: number
}

export const INITIAL_CHAT_UNREAD: ChatUnreadState = { seen: null, unread: 0 }

/**
 * Next badge state for a new `chatLastId` from the room poll. The first observation is a baseline (history
 * is not "new"); while the panel is open everything counts as seen. Hidden, each advance adds the ids' worth of
 * one poll: the server only exposes the newest id, so a burst between two polls counts as at least one.
 */
export function nextChatUnread(state: ChatUnreadState, lastId: number, open: boolean): ChatUnreadState {
  // 0 = no observation (visitor, finished room): forget the baseline so joining does not look like news.
  if (lastId === 0) return INITIAL_CHAT_UNREAD
  if (state.seen === null || open) return { seen: lastId, unread: 0 }
  if (lastId > state.seen) return { seen: lastId, unread: state.unread + 1 }
  return state
}

/** Unread count of a room chat that is currently hidden (`open` false); resets when it is opened. */
export function useChatUnread(chatLastId: number | undefined, open: boolean): number {
  const [state, setState] = useState(INITIAL_CHAT_UNREAD)
  useEffect(() => {
    if (chatLastId === undefined) return
    setState((s) => nextChatUnread(s, chatLastId, open))
  }, [chatLastId, open])
  return open ? 0 : state.unread
}
