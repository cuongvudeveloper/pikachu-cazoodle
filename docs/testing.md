# Testing

**Last updated:** 2026-12-05
**Source of truth:** `vitest.config.ts`, `vitest.worker.config.ts`, `tests/**`.

## Projects

Vitest runs three projects, defined in `vitest.config.ts` (the worker project in `vitest.worker.config.ts`):

| Project | Environment | Files | Covers |
|---|---|---|---|
| `unit` | Node | `tests/unit/**/*.test.ts` | Shared engines and parsers: Pikachu board, game flow, progress checks, ranking; Ludo engine; Cờ tỷ phú engine; Olympia engine and answer grading; settings parsing; registry |
| `web` | jsdom with Testing Library | `tests/web/**/*.test.{ts,tsx}` | Client helpers and components: API error mapping, polling, settings form, Pikachu and Ludo match views, waiting room, accessibility of UI primitives |
| `worker` | workerd through `@cloudflare/vitest-pool-workers` | `tests/worker/**/*.test.ts` | The Hono app against a real D1 binding: auth, rooms, lobby, chat, presence, direct messages, Pikachu, Ludo, Olympia and Cờ tỷ phú matches, the Olympia question draws, ratings |

### What the suites assert

- **unit.** Engine behaviour in detail: 55 Ludo engine tests (state creation, exit rolls, captures, jump, exact and free home climb, reverse, two dice and doubles, extra-turn cap, win and scoring, strict action parsing, timeouts, auto-play, drops) plus a random simulation of about 2000 games over every rule combination; 41 Pikachu game-flow tests (scoring, levels, solo versus room, pick, hint, shuffle, deadlock, clock, resize, determinism); 22 progress-check tests; 17 engine and 8 board tests; 8 ranking tests; 20 settings tests; 20 Olympia engine tests (every round's scoring, buzzers, steals, the star, hidden VCNV answers, grace window, leaving, empty bank) with a random simulation of 25 whole matches, and 9 answer-grading tests built from real bank answers; 20 Cờ tỷ phú engine tests (buying, doubles and jail, auctions, rent, even building and hotels, debt and bankruptcy, trades, timeouts, ranking, strict action parsing) with a random simulation of 45 whole games checking the building supply, ownership and cash invariants.
- **web.** Polling backoff and hidden-tab behaviour, the settings form and its validation, Pikachu solo and room match views (including spectating), Ludo match, geometry, event callouts and animation playback order, waiting-room permissions, the room-chat unread badge logic, API error mapping, dialog and button accessibility.
- **worker.** Auth flows and HTTP guards (CSRF, body shape, JSON 404, security headers, login rate limit); room setup, seats, roles, choices, owner rules, locks, ownership transfer, idle eviction, quick play and chat; Pikachu entry, progress checks, redaction, clock-finished recording, idempotent recording, solo bounds; Ludo turn validation, timeouts, forfeit and Elo; Olympia question draws, hidden answers, turn checks, a whole match on timeouts, forfeit; Cờ tỷ phú turn validation, timeouts, forfeit and clock-finished recording.

## Commands

```bash
npm test                          # all three projects
npm run test:watch                # watch mode
npx vitest run --project unit     # one project: unit, web or worker
npx vitest run tests/unit/pikachu/game.test.ts   # one file
npm run typecheck                 # tsc for web, worker and tests
npm run lint                      # ESLint
npm run check                     # typecheck + lint + test + build
```

## Worker suite details

- Migrations are read from `migrations/` with `readD1Migrations` and applied in `tests/worker/setup.ts` before each test file.
- The Worker runs with `wrangler.jsonc`, with `compatibilityDate` overridden to `2026-08-01` because the bundled workerd can be older than the config's date.
- The suite drives the app through `SELF.fetch`, with a small cookie-jar client in `tests/worker/helpers.ts`. Clock jumps use `vi.setSystemTime` (helper `advance(ms)`).
- The repository does not set storage isolation explicitly; it follows the pool's defaults.

## The frozen oracle (`tests/legacy`)

`tests/legacy/` is a frozen copy of the original Pikachu client (algorithms, scoring, level and deadlock flow, clock, settings parser, chooseSize) copied with only the browser plumbing replaced. The Ludo engine has no oracle: its spec is the reference rules in [games/ludo](games/ludo.md). Its header says: **FROZEN ORACLE. DO NOT EDIT TO MAKE THE NEW CODE PASS.**

- Used by `tests/unit/pikachu/` (board, engine, differential game flow, via `drive.ts`) and `tests/unit/settings.test.ts` (original parser).
- The differential tests drive the legacy and new code with the same random sequence and compare the results step by step.
- **Never edit `tests/legacy/` to match new code.** If a differential test fails, the new code is wrong. A deliberate rule change is a separate decision: it changes the differential test's expectation for that case, and the oracle stays as it is.
- Pikachu gameplay must stay identical to the original. See [architecture](architecture.md#original-implementation-regression-source-of-truth).

## Not covered

- No browser end-to-end tests. Real deployment, remote D1 and multi-device timing are checked by hand.
- No coverage thresholds are configured.
- Long-running clocks are simulated, not waited out. Lazy transitions are tested through the same read paths the app uses.
