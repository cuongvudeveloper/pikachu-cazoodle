# Architecture

Cazoodle is a multi-game board game platform. One Cloudflare Worker serves a JSON API and a
single-page app; all state lives in one Cloudflare D1 database.

Other docs: index in [README](README.md). API reference [api](api.md), schema [database](database.md),
rules [gameplay](gameplay.md) and the game docs in [games/](games/pikachu.md), security [security](security.md),
tests [testing](testing.md).

**Hard constraints**

- Backend: Cloudflare Workers only (Hono router). Database: Cloudflare D1 only, D1/SQLite SQL.
- No Durable Objects, KV, R2, Queues, Node servers or other providers. Real-time is HTTP polling. The one exception is room voice: browsers talk to each other over WebRTC, with the offers and answers relayed through D1, and audio goes through Cloudflare Realtime TURN when the networks block a direct link (the Worker mints short-lived credentials; see [gameplay](gameplay.md#voice)).
- Static files are served through the Worker's `ASSETS` binding (Workers Static Assets).
- Code, comments and docs are English. Every user-facing string in the UI is Vietnamese.
- Nothing is deployed from this repository's scripts. There is no `deploy` script on purpose.

## Layout

| Path | Owner | Contents |
|---|---|---|
| `src/shared/` | shared | Pure TypeScript used by both sides. No DOM, no Workers globals. |
| `src/shared/api.ts` | shared | HTTP contract: request bodies, response DTOs, error codes. Route reference: [api](api.md). |
| `src/shared/games/types.ts` | shared | Game plug-in metadata types (`GameMeta`, `SettingField`, ...). |
| `src/shared/games/settings.ts` | shared | `makeParseSettings(fields)` total parser, `defaultsFromFields`. |
| `src/shared/games/index.ts` | shared | Registry of `GameMeta` (`GAMES`, `getGameMeta`, `isGameId`, `listGames`). |
| `src/shared/games/pikachu/` | shared | Pikachu engine (board, pathfinding, gravity, game state machine), settings, progress validation, ranking. |
| `src/shared/games/ludo/` | shared | Ludo rules engine (`engine.ts`, which also holds the ranking), types, settings, characters, metadata. |
| `src/shared/games/olympia/` | shared | Olympia quiz engine (`engine.ts`, rounds, scoring, ranking), answer grading (`answer.ts`), types, settings, metadata. Reuses the Ludo characters and backdrop setting. |
| `src/shared/games/typhu/` | shared | Cờ tỷ phú engine (`engine.ts`, turns, rent, building, auctions, trades, debt, ranking), board and cards, types, settings, metadata. Reuses the Ludo characters and backdrop setting. |
| `src/worker/app.ts`, `index.ts`, `env.ts` | worker | Hono app wiring, Worker entry point, bindings (`DB`, `ASSETS`) and context types. |
| `src/worker/http/`, `src/worker/auth/` | worker | Error codes and `ApiException`, middleware (headers, CSRF, body limit), body parsing; password hashing, sessions, input rules. |
| `src/worker/routes/` | worker | HTTP handlers, one file per area. Thin: parse the request, call a service, return JSON. |
| `src/worker/services/` | worker | Game-agnostic room rules: lifecycle (lazy clock and reconcile, settling), room actions, play, matchmaking, match recording, Elo, rate limits, sweeps, room views. |
| `src/worker/db/` | worker | D1 repositories. SQL only; rules live in `services/`. |
| `src/worker/games/` | worker | Server side of each game (`ServerGame`), registry `SERVER_GAMES`. |
| `migrations/` | worker | D1 migrations, applied in name order (`0001_init.sql`, ...). |
| `src/web/` | web | React 19 SPA (Vite, React Router 7, Tailwind CSS 4). |
| `src/web/ui/` | web | Design system components. |
| `src/web/games/` | web | Client side of each game, registry `WEB_GAMES` with lazy components. |
| `public/` | web | Static assets copied as-is (`/games/pikachu/images`, `/games/pikachu/sound`, favicons). |
| `tests/unit/` | all | Vitest, Node environment: shared engines, parsers, Pikachu regression suite. |
| `tests/web/` | web | Vitest + jsdom + Testing Library: UI components. |
| `tests/worker/` | worker | Vitest + `@cloudflare/vitest-pool-workers`: API and D1 integration tests. |
| `tests/legacy/` | all | Frozen copy of the original Pikachu algorithms, used only as the regression oracle. |

## Adding a game

1. `src/shared/games/<id>/` — rules and a `meta.ts` exporting a `GameMeta`; add the id to `GameId`,
   the meta to `GAMES` and a settings parser to `PARSERS` in `src/shared/games/index.ts`.
2. `src/worker/games/<id>.ts` — a `ServerGame` (start plan, action or progress hook, reconcile,
   results, `isRanked`, `settleMs`); add it to `SERVER_GAMES`.
3. `src/web/games/<id>/` — the match component (and optional solo/results views); add it to
   `WEB_GAMES`.
4. `migrations/00NN_<name>.sql` — insert the id into `games`. `rooms`, `matches` and the stats tables
   reference that table, so rooms of the new game fail without the row. See
   [database](database.md#migrations).

The room lifecycle, matchmaking, chat, history, statistics and rankings are game-agnostic and need
no change. Add the game's rules and anti-cheat notes under `docs/games/` (follow the existing files there).

## Request flow

1. The browser calls `/api/*`. Cloudflare runs the Worker only for `/api/*` (`run_worker_first`).
   Every other path is served from `dist/client` by the assets binding, with `index.html` as the
   single-page fallback. Unknown non-API paths that reach the Worker are also passed to the assets binding.
2. Hono runs, in order: the security headers (added to the response), the client IP from
   `cf-connecting-ip`, the CSRF guard for non-GET requests, the body size check, and session loading
   (cookie to token hash to session row; an invalid cookie is cleared).
3. The route handler parses its body with a Zod schema and calls `requireUser` where needed.
4. Room reads and writes go through `refreshRoom` first (services/lifecycle.ts). It applies the clock,
   the game's lazy reconcile (timeouts, stale players) and match recording when they are due. Game
   actions, progress and entry then call the game's `ServerGame` hooks (services/play.ts).
5. Repositories (`db/`) run SQL, usually as one D1 batch, with guards in the SQL so concurrent writes
   cannot break a rule.
6. The response is JSON. `ApiException` becomes `{ "error": code }` with its mapped status; any other
   error becomes `500 internal` and is logged.

The route list is in [api](api.md). The rules behind steps 4 and 5 are in [gameplay](gameplay.md).

## Polling cadences

The client has no push channel. Each view polls with `usePolling` (`src/web/lib/usePolling.ts`):
failures double the delay up to a cap, and by default polling pauses while the tab is hidden.

| View | Request | Interval | While hidden |
|---|---|---|---|
| Lobby (`/lobby`) | room list | 4 s | paused |
| Home | room list | 5 s | paused |
| Home | overview | 20 s | paused |
| Home | leaderboard | 60 s | paused |
| Games (`/games`) | overview | 30 s | paused |
| Game page (`/games/:gameId`) | room list | 5 s | paused |
| Game page | leaderboard | 60 s | paused |
| Leaderboard (`/leaderboard`) | leaderboard | 30 s | paused |
| Current room banner | my room | 15 s | paused |
| Room (`/rooms/:id`), members | `POST sync` (heartbeat) | 2 s while playing, 3 s while waiting, 3 s after finish until recorded, then stopped | every 10 s |
| Room voice, participants | `POST voice/sync` (heartbeat + signalling) | 1 s while negotiating or sending, 3 s once connected, backoff capped at 8 s | every 4 s |
| Room chat, members | chat messages (skipped while the room poll's `chatLastId` shows nothing new; a higher id fetches at once) | 2.5 s | every 15 s |
| Pikachu match | progress (also the heartbeat) | 1.5 s | every 10 s |
| Shell (signed in) | presence + unread DM total (also the presence heartbeat) | 20 s | every 45 s |
| Shell (everyone) | announcements (bell badge) | 60 s | paused |
| DM dock, conversation list | conversations | 5 s | paused |
| DM dock, open thread | messages after the last id | 2.5 s | every 20 s |

Failure backoff caps at 15 s on the room page and 30 s elsewhere. The room page uses `sync` for
members and the read-only `GET` for visitors.

## Original implementation (regression source of truth)

The pre-rebuild code is no longer in the git history. Its Pikachu algorithms and game flow
(and the original board generator and settings parser) are frozen verbatim in
`tests/legacy/`, which the regression suite uses as the oracle. Never edit `tests/legacy/` to
match new code; Pikachu gameplay must stay identical to it.
