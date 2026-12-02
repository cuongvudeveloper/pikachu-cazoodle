import { createBrowserRouter, type RouteObject } from 'react-router-dom'
import { RouteError } from './components/RouteError'
import { Shell } from './components/Shell'
import { Spinner } from './ui'

/** Shown by the data router while the initial route modules load. */
function HydrateFallback() {
  return (
    <div className="grid min-h-dvh place-items-center bg-ink-950" role="status" aria-label="Đang tải…">
      <Spinner size={32} label="Đang tải…" />
    </div>
  )
}

// Every page module exports `Component`; React Router loads it lazily per route.
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Shell />,
    errorElement: <RouteError />,
    HydrateFallback,
    children: [
      {
        errorElement: <RouteError />,
        children: [
      { index: true, lazy: () => import('./pages/HomePage') },
      { path: 'games', lazy: () => import('./pages/GamesPage') },
      { path: 'games/:gameId', lazy: () => import('./pages/GamePage') },
      { path: 'lobby', lazy: () => import('./pages/LobbyPage') },
      { path: 'rooms/:id', lazy: () => import('./pages/room/RoomPage') },
      { path: 'solo/:gameId', lazy: () => import('./pages/SoloPage') },
      { path: 'leaderboard', lazy: () => import('./pages/LeaderboardPage') },
      { path: 'leaderboard/:gameId', lazy: () => import('./pages/LeaderboardPage') },
      { path: 'u/:username', lazy: () => import('./pages/ProfilePage') },
      { path: 'matches/:id', lazy: () => import('./pages/MatchPage') },
      { path: 'login', lazy: () => import('./pages/LoginPage') },
      { path: 'register', lazy: () => import('./pages/RegisterPage') },
      { path: 'settings', lazy: () => import('./pages/SettingsPage') },
      { path: '*', lazy: () => import('./pages/NotFoundPage') },
        ],
      },
    ],
  },
]

export const router = createBrowserRouter(routes)
