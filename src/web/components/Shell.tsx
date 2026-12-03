import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigation } from 'react-router-dom'
import { AuthProvider, useAuth } from '../lib/auth'
import { onUnauthorized } from '../lib/api'
import { GamesProvider } from '../lib/games'
import { cx } from '../lib/cx'
import { Avatar, IconButton, LinkButton, ToastProvider, useToast } from '../ui'
import { LogoutIcon, MenuIcon, SettingsIcon, UserIcon, XIcon } from '../ui/icons'
import { AnnouncementsButton } from './AnnouncementsButton'
import { CurrentRoomBanner } from './CurrentRoomBanner'
import { Logo } from './Logo'
import { DmButton } from './social/DmButton'
import { DmDock } from './social/DmDock'
import { OnlineMenu } from './social/OnlineMenu'
import { SocialProvider } from './social/SocialProvider'

const LINKS = [
  { to: '/games', label: 'Trò chơi' },
  { to: '/lobby', label: 'Sảnh' },
  { to: '/leaderboard', label: 'Xếp hạng' },
] as const

function NavItem({ to, label, onClick }: { to: string; label: string; onClick?: () => void }) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      className={({ isActive }) =>
        cx(
          'relative rounded-control px-3 py-2 text-sm font-semibold transition-colors',
          isActive ? 'text-brass-300' : 'text-paper-200 hover:text-paper-50',
        )
      }
    >
      {({ isActive }) => (
        <>
          {label}
          {isActive && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-brass-400" />}
        </>
      )}
    </NavLink>
  )
}

function UserMenu() {
  const { user, logout, loading } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (loading) return <div className="size-9 animate-pulse rounded-full bg-ink-700" aria-hidden="true" />
  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <LinkButton to="/login" variant="ghost" size="sm" className="hidden sm:inline-flex">
          Đăng nhập
        </LinkButton>
        <LinkButton to="/register" variant="primary" size="sm">
          Đăng ký
        </LinkButton>
      </div>
    )
  }
  const item = 'flex w-full items-center gap-2.5 rounded-chip px-3 py-2 text-left text-sm text-paper-100 hover:bg-ink-700'
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Tài khoản của ${user.displayName}`}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-full p-0.5 pr-3 hover:bg-ink-700"
      >
        <Avatar user={user} size="sm" />
        <span className="hidden max-w-28 truncate text-sm font-semibold text-paper-50 md:inline">{user.displayName}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-56 animate-pop-in rounded-card border border-ink-600 bg-ink-800 p-1.5 shadow-float">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold text-paper-50">{user.displayName}</p>
            <p className="truncate text-xs text-paper-400">@{user.username}</p>
          </div>
          <Link role="menuitem" to={`/u/${encodeURIComponent(user.username)}`} className={item} onClick={() => setOpen(false)}>
            <UserIcon size={16} /> Hồ sơ của tôi
          </Link>
          <Link role="menuitem" to="/settings" className={item} onClick={() => setOpen(false)}>
            <SettingsIcon size={16} /> Cài đặt
          </Link>
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={async () => {
              setOpen(false)
              try {
                await logout()
                toast.info('Bạn đã đăng xuất.')
                navigate('/')
              } catch (err) {
                toast.fromError(err)
              }
            }}
          >
            <LogoutIcon size={16} /> Đăng xuất
          </button>
        </div>
      )}
    </div>
  )
}

function LoadingBar() {
  const nav = useNavigation()
  const active = nav.state !== 'idle'
  return (
    <div
      role="progressbar"
      aria-hidden={!active}
      aria-label="Đang tải trang…"
      className={cx(
        'pointer-events-none fixed inset-x-0 top-0 z-[70] h-0.5 overflow-hidden transition-opacity duration-(--duration-base)',
        active ? 'opacity-100' : 'opacity-0',
      )}
    >
      <div className="h-full w-1/3 animate-loadbar bg-brass-400" />
    </div>
  )
}

function Frame() {
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const inRoom = /^\/rooms\/\d+/.test(location.pathname)
  const { setUser } = useAuth()
  const navigate = useNavigate()
  const pathRef = useRef(location.pathname + location.search)
  // The page frame is locked to the viewport; <main> is the scroll container.
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => {
    pathRef.current = location.pathname + location.search
  })

  // The session expired server-side: drop the cached user and, on login-only pages, go to /login.
  useEffect(
    () =>
      onUnauthorized(() => {
        setUser(null)
        const path = pathRef.current
        if (/^\/settings(\/|$|\?)/.test(path)) navigate(`/login?next=${encodeURIComponent(path)}`, { replace: true })
      }),
    [setUser, navigate],
  )

  // Close the mobile menu on navigation and scroll to top on page change.
  useEffect(() => {
    setMenuOpen(false)
    if (!inRoom) mainRef.current?.scrollTo(0, 0)
  }, [location.pathname, inRoom])

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden">
      <LoadingBar />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] focus:rounded-control focus:bg-brass-400 focus:px-3 focus:py-2 focus:text-ink-950"
      >
        Chuyển đến nội dung chính
      </a>
      <header className="relative z-30 flex-none border-b border-ink-700/80 bg-ink-900/85 backdrop-blur-md">
        <div className="mx-auto flex h-(--nav-h) max-w-7xl items-center gap-3 px-4">
          <IconButton label={menuOpen ? 'Đóng menu' : 'Mở menu'} className="md:hidden" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
            {menuOpen ? <XIcon /> : <MenuIcon />}
          </IconButton>
          <Logo />
          <nav aria-label="Điều hướng chính" className="ml-4 hidden items-center gap-1 md:flex">
            {LINKS.map((l) => (
              <NavItem key={l.to} {...l} />
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <AnnouncementsButton />
            <OnlineMenu />
            <DmButton />
            <UserMenu />
          </div>
        </div>
        {menuOpen && (
          <nav aria-label="Điều hướng trên điện thoại" className="animate-fade-in border-t border-ink-700 bg-ink-900 px-4 py-2 md:hidden">
            {LINKS.map((l) => (
              <div key={l.to}>
                <NavItem {...l} onClick={() => setMenuOpen(false)} />
              </div>
            ))}
          </nav>
        )}
      </header>
      <CurrentRoomBanner />
      <DmDock />
      <main
        ref={mainRef}
        id="main"
        tabIndex={-1}
        className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain focus:outline-none"
      >
        <div className="flex-1">
          <Outlet />
        </div>
        {!inRoom && (
          <footer className="border-t border-ink-800 py-6 text-center text-xs text-paper-400">
            Cazoodle – sân chơi board game nội bộ. Chúc bạn chơi vui!
          </footer>
        )}
      </main>
    </div>
  )
}

/** App shell: providers, top navigation, loading bar and the routed page. */
export function Shell() {
  return (
    <AuthProvider>
      <GamesProvider>
        <ToastProvider>
          <SocialProvider>
            <Frame />
          </SocialProvider>
        </ToastProvider>
      </GamesProvider>
    </AuthProvider>
  )
}
