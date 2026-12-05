# Cazoodle

Multi-game board game platform for coworkers: shared accounts, profiles, rooms, quick play,
spectating, chat, match history, statistics, Elo ratings and leaderboards. Games: **Pikachu**
(tile matching, gameplay identical to the original), **Cờ cá ngựa** (Ludo), **Đường lên đỉnh Olympia** (quiz on the Olympia question bank) and **Cờ tỷ phú** (property trading).

Stack: Cloudflare Workers (Hono) + Cloudflare D1 only, React 19 SPA (Vite, React Router,
Tailwind CSS 4) served as Workers Static Assets. Real-time updates use HTTP polling.

Documentation index: [docs/README.md](docs/README.md). Architecture, layout and how to add a game:
[docs/architecture.md](docs/architecture.md).

## Setup

```bash
npm install
npm run db:migrate:local   # creates the local D1 schema (migrations/0001_init.sql)
npm run dev:worker         # builds the SPA and runs wrangler dev on http://127.0.0.1:8787
npm run dev                # optional: Vite dev server with /api proxied to :8787
```

### Secrets

| Variable | Purpose |
|---|---|
| `SESSION_SECRET` | Required, at least 16 characters. HMAC key that signs the session cookie. Without it login and register answer 500 and everyone is anonymous. |
| `GIPHY_API_KEY` | Optional. Enables the GIF picker in chat; without it the picker shows "Chưa cấu hình GIF". |
| `TURN_KEY_ID`, `TURN_KEY_API_TOKEN` | Optional. A Cloudflare Realtime TURN key (dashboard: Realtime > TURN Server > Create). Lets room voice relay audio when the networks block a direct link; without them voice uses public STUN only. |
| `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN` | Optional, with the TURN key. The Cloudflare account id and an API token with "Account Analytics: Read". The Worker reads this month's TURN egress and switches room voice off once it reaches the cap; without them usage is not capped. |
| `TURN_QUOTA_GB` | Optional. Monthly TURN egress cap in GB, default `950` (Cloudflare's free Realtime allowance is 1,000 GB a month, shared by TURN and SFU). |

Locally put them in `.dev.vars` (not committed). In production:

```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put GIPHY_API_KEY
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_KEY_API_TOKEN
npx wrangler secret put CF_ACCOUNT_ID
npx wrangler secret put CF_ANALYTICS_TOKEN
```

## Scripts

| Command | What it does |
|---|---|
| `npm run build` | Builds the SPA into `dist/client`. |
| `npm run typecheck` | `tsc` for web, worker and tests. |
| `npm run lint` | ESLint. |
| `npm test` | Vitest: `unit` (engines + Pikachu regression vs the frozen original in `tests/legacy`), `web` (jsdom UI), `worker` (API + D1 via `@cloudflare/vitest-pool-workers`). |
| `npm run check` | typecheck + lint + test + build. |
| `npm run db:migrate:local` / `db:migrate:remote` | Apply D1 migrations. |
| `npm run db:seed:olympia:local` / `db:seed:olympia:remote` | Load the Olympia question bank (idempotent). |
| `npm run db:hash:olympia:local` / `db:hash:olympia:remote` | Hash the questions already in the database, for de-duplication. |

## Production (manual — nothing in this repo deploys automatically)

The schema is brand new. An existing production database must be reset first (drop all old
tables, including `d1_migrations`), then:

```bash
npm run db:migrate:remote
npm run db:seed:olympia:remote
npm run build
npx wrangler deploy
```

`workers_dev` and preview URLs are disabled in `wrangler.jsonc`; attach a route or custom domain.
