import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { LoginBody, MeResponse, RegisterBody } from '../../shared/api'
import { api } from './api'
import { isAbortError, isErrorCode } from './errors'

export type AuthUser = NonNullable<MeResponse['user']>

interface AuthContextValue {
  /** Current user, or null when logged out / not yet known. */
  user: AuthUser | null
  /** True until the first GET /api/auth/me resolves. */
  loading: boolean
  error: unknown
  refresh: () => Promise<void>
  login: (body: LoginBody) => Promise<AuthUser>
  register: (body: RegisterBody) => Promise<AuthUser>
  logout: () => Promise<void>
  /** Replace the cached user (after a profile update). */
  setUser: (user: AuthUser | null) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const refresh = useCallback(async () => {
    try {
      // Retry transient network failures so a blip does not look like "logged out".
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await api.me()
          setUser(res.user)
          setError(null)
          break
        } catch (err) {
          if (!isErrorCode(err, 'network') || attempt >= 3) throw err
          await new Promise((r) => setTimeout(r, 500 * 2 ** attempt))
        }
      }
    } catch (err) {
      if (!isAbortError(err)) setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const login = useCallback(async (body: LoginBody) => {
    const res = await api.login(body)
    if (!res.user) throw new Error('missing user')
    setUser(res.user)
    return res.user
  }, [])

  const register = useCallback(async (body: RegisterBody) => {
    const res = await api.register(body)
    if (!res.user) throw new Error('missing user')
    setUser(res.user)
    return res.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, error, refresh, login, register, logout, setUser }),
    [user, loading, error, refresh, login, register, logout],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
