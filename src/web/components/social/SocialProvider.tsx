import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { OnlineUser, UserPublic } from '../../../shared/api'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { usePolling } from '../../lib/usePolling'

interface SocialApi {
  online: OnlineUser[]
  /** Total unread direct messages, from the same presence poll. */
  unreadDm: number
  dmOpen: boolean
  /** The open conversation, or null for the conversation list. */
  dmPeer: UserPublic | null
  /** Opens the DM dock on a conversation (or on the list when `peer` is omitted). */
  openDm: (peer?: UserPublic | null) => void
  closeDm: () => void
  toggleDm: () => void
  /** Re-reads presence + unread now (e.g. after marking a thread read). */
  refreshPresence: () => Promise<void>
}

const NOOP: SocialApi = {
  online: [],
  unreadDm: 0,
  dmOpen: false,
  dmPeer: null,
  openDm: () => undefined,
  closeDm: () => undefined,
  toggleDm: () => undefined,
  refreshPresence: () => Promise.resolve(),
}

const SocialContext = createContext<SocialApi>(NOOP)

/** Without a provider (isolated component tests) the hook is inert. */
export const useSocial = (): SocialApi => useContext(SocialContext)

/** Site-wide presence poll (also the heartbeat that keeps this user "online") and the DM dock state. */
export function SocialProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [dmOpen, setDmOpen] = useState(false)
  const [dmPeer, setDmPeer] = useState<UserPublic | null>(null)

  // A different account (logout/login) must not inherit an open conversation.
  const [owner, setOwner] = useState(user?.id)
  if (owner !== user?.id) {
    setOwner(user?.id)
    setDmOpen(false)
    setDmPeer(null)
  }

  const poll = usePolling((signal) => api.presence({ signal }), 20_000, {
    key: `presence|${user?.id ?? 0}`,
    enabled: !!user,
    hiddenIntervalMs: 45_000,
    maxBackoffMs: 60_000,
  })
  const { refresh } = poll
  const data = user ? poll.data : undefined

  const openDm = useCallback((peer?: UserPublic | null) => {
    setDmPeer(peer ?? null)
    setDmOpen(true)
  }, [])
  const closeDm = useCallback(() => setDmOpen(false), [])
  const toggleDm = useCallback(() => setDmOpen((o) => !o), [])

  const value = useMemo<SocialApi>(
    () => ({
      online: data?.users ?? [],
      unreadDm: data?.unreadDm ?? 0,
      dmOpen: !!user && dmOpen,
      dmPeer,
      openDm,
      closeDm,
      toggleDm,
      refreshPresence: refresh,
    }),
    [data, user, dmOpen, dmPeer, openDm, closeDm, toggleDm, refresh],
  )
  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>
}
