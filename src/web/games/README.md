# Web game plug-ins

Each game ships its client in `src/web/games/<id>/` and registers it in `src/web/games/index.ts`
(`WEB_GAMES: Record<GameId, WebGame>`). The room page, lobby, chat, results and rankings are
game-agnostic; a game only supplies the pieces below.

## Contract (`types.ts`)

```ts
interface WebGame {
  Match: LazyExoticComponent<ComponentType<MatchProps>>        // required
  Solo?: LazyExoticComponent<ComponentType<SoloProps>>         // when GameMeta.hasSolo
  MemberProgress?: ComponentType<{ member: RoomMember; room: RoomView }>  // sidebar standings cell
}

interface MatchProps {
  room: RoomView          // fresh on every sync poll (2 s while playing)
  serverNow: number       // server time of that response
  me: UserPublic | null
  refresh: () => Promise<void>
  onRoomUpdate: (r: RoomResponse) => void
}
interface SoloProps { me: UserPublic | null }
```

`Match` and `Solo` must be the **default export** of their module (they are loaded with `lazy(() => import(...))`).

## Rules for a Match component

- It is mounted only while `room.status === 'playing'` for members (players and spectators). It is
  rendered full-bleed: the parent gives it a box that fills the viewport below the top bar, so use
  `h-full w-full` and manage your own scrolling. Do not add page padding.
- The room page owns sync polling (`POST /api/rooms/:id/sync`). Never poll the same route yourself.
  Read `room.members[i].progress`, `room.gameState`, `room.endsAt`.
- Actions: call `api.action(room.id, body)` (authority `server`) or `api.enter(room.id)` once and then
  `api.progress(room.id, body)` (authority `client`). Pass every returned `RoomResponse` to
  `onRoomUpdate` so the UI reflects it immediately. On failure show `toast.fromError(err)`
  (`useToast` from `../../ui`); messages are already Vietnamese (`lib/errors.ts`).
- Page exit: `window.addEventListener('pagehide', () => api.forfeitBeacon(room.id))` for client-authoritative
  games that must forfeit when the tab closes.
- Server clock: `const now = useServerClock(serverNow)` (from `../../lib/clock`) returns a stable
  `() => number` estimating server time; combine with `room.endsAt`. `Countdown` / `Clock` in `ui/`
  render a timer.
- When the room becomes `finished` the room page unmounts `Match` and shows the shared results view.
- Use design tokens from `src/web/styles.css` (`bg-ink-900`, `text-paper-100`, `text-brass-400`, ...)
  and `--accent` (the game's `GameMeta.accent`, set on the room page root as `bg-(color:--accent)`).
  Every user-visible string must be Vietnamese; code and comments English.

## Solo

`/solo/:gameId` renders `Solo` for any visitor. When `me` is not null, report the final result with
`api.soloResult(gameId, { score, level, durationSeconds, outcome })` (history only, unranked). Static
assets (sprites, sounds) live in `public/games/<id>/` and are referenced as `/games/<id>/...`.

## MemberProgress

Optional small cell (a few words) shown beside each member in the playing sidebar, for example
Pikachu score and level. `member.progress` is `unknown`; narrow it defensively.
