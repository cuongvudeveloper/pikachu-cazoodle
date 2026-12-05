# Security

**Last updated:** 2026-12-05
**Source of truth:** `src/worker/auth/`, `src/worker/http/middleware.ts`, `src/worker/services/rateLimit.ts`, `public/_headers`.

This is an internal, casual platform for coworkers. Security and anti-cheat are **moderate by design**: they stop accidents and casual tampering, not a determined attacker. Known limitations are listed at the end.

## Accounts and sessions

- **Usernames:** 3-24 characters. Letters or digits at both ends; letters, digits, `_`, `.`, `'` and `-` in the middle. Latin mixed with Cyrillic or Greek is rejected (look-alike impersonation). Uniqueness uses NFKC plus lowercase, so `Bob` and `bob` collide.
- **Passwords:** 6-128 characters. Stored as PBKDF2-SHA256, 100,000 iterations, a random 16-byte salt and a 256-bit hash (format in [database](database.md#tables)). Login for an unknown username still runs a hash, so timing does not reveal which names exist.
- **Session token:** 32 random bytes, sent as the cookie `cz_session`. The cookie value is `<token>.<base64url HMAC-SHA256(SESSION_SECRET, token)>`; the MAC is verified in constant time before any database lookup, and a bad or unsigned cookie is treated as anonymous and cleared. If `SESSION_SECRET` is missing or shorter than 16 characters, login and register answer 500 `internal` and every request is anonymous. Only the token's SHA-256 is stored. The cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, and lasts 30 days. Over HTTPS it is `Secure` with the `__Host-` prefix.
- **Expiry:** fixed at 30 days from creation. It does not slide. Expired sessions are purged (see [database](database.md#retention-and-sweeps)).
- **Logout** deletes the current session. **Password change** deletes all other sessions. **Account deletion** removes all sessions.
- **Last seen:** written at most once a minute per user, on authenticated requests.
- **Not provided:** password reset, email, two-factor authentication, admin roles.

## Request protection

- **CSRF.** Every non-GET request must carry an `Origin` header equal to the request's origin. If `Origin` is absent, `Sec-Fetch-Site` must be `same-origin`. Otherwise `403 csrf`.
- **Body size.** 64 KB, checked from `Content-Length` and again on the real bytes (`413 payload_too_large`).
- **Input validation.** Zod schemas at the edge, then app rules. Control and bidirectional-override characters are rejected in names and text. Bios may contain line breaks.
- **Profile pictures.** Only WebP, JPEG and PNG are accepted (never SVG). The decoded bytes must start with the signature of the declared type and are at most 40 KB. They are served from `/api/avatars/:id` with the stored type, `nosniff` and the API CSP, so a picture cannot run script.
- **Ids.** Path ids must be positive integers of at most 15 digits.
- **Errors.** Stable codes only. An unexpected error returns `internal` with no details, and is logged.

## Security headers

Set by the Worker on every API response:

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Content-Security-Policy` (below)
- `Permissions-Policy: camera=(), microphone=(self), geolocation=()`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cache-Control: no-store` on `/api/*`, except `/api/avatars/:id` (versioned URL, `public, max-age=31536000, immutable`)
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` over HTTPS only

Static files (the SPA shell and assets) get the same headers from `public/_headers`, plus `Cache-Control: public, max-age=31536000, immutable` for `/assets/*`. That file has no COOP or HSTS entry, so static responses do not carry them from this repository.

**Content-Security-Policy** (identical in both places):

```
default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://media.giphy.com https://*.giphy.com;
media-src 'self'; connect-src 'self' https://cloudflareinsights.com; font-src 'self'; object-src 'none'; base-uri 'self';
form-action 'self'; frame-ancestors 'none'
```

`'unsafe-inline'` is allowed for styles only. `static.cloudflareinsights.com` (script) and `cloudflareinsights.com` (beacon POST) are allowed for the Cloudflare Web Analytics script that Cloudflare injects at the edge.

## Rate limits

Only the limits below exist. Everything else is unthrottled.

| Limit | Key | Rule | Response |
|---|---|---|---|
| Login | client IP + username | 15 attempts per 10 minutes. Every attempt counts; a success clears the counter. | `429 rate_limited` |
| Game actions | user | 120 per minute, on `POST /api/rooms/:id/action` | `429 rate_limited` |
| Avatar upload | user | 10 per 10 minutes, on `POST /api/account/avatar` | `429 rate_limited` |
| Chat | user + room | one message per 1.5 seconds (see [gameplay](gameplay.md#chat)) | `429 rate_limited` |
| Direct messages | sender | one message per second (see [gameplay](gameplay.md#presence-and-direct-messages)) | `429 rate_limited` |

- The client IP comes from `cf-connecting-ip`. Without it, all such requests share the key `unknown`.
- Counters live in the `rate_limits` table. Rows older than an hour are purged at random on about 1% of checks.
- **Not rate limited:** registration, room creation, profile and password changes, account deletion, progress writes (progress writes are throttled in the game rules, see [games/pikachu](games/pikachu.md#timers-and-cadences)), and all reads.

## Anti-cheat

Anti-cheat is per game and summarised here. Details and the exact checks are in the game docs.

- **Pikachu** is client-authoritative. The server hides the boards until entry, bounds and plausibility-checks every progress report, and eliminates silent or replayed players. See [games/pikachu](games/pikachu.md#anti-cheat-checks).
- **Ludo** is server-authoritative. The server owns the dice, the turn order and the rules, and checks every action. See [games/ludo](games/ludo.md#authority-and-anti-cheat).
- **Cờ tỷ phú** is server-authoritative. The server owns the dice and card draws and checks every action, amount and building rule. See [games/typhu](games/typhu.md#authority-and-anti-cheat).
- **Olympia** is server-authoritative. Answers stay in `rooms.secret_json` until the reveal and the server grades every answer. See [games/olympia](games/olympia.md#authority-and-anti-cheat).
- **Ranking integrity.** Ratings and leaderboards count only ranked matches. Pikachu rooms with changed rules, or with no progress reports, are unranked. See [gameplay](gameplay.md#ranked-or-unranked).

## Known limitations

- **Pikachu results are client-reported** within bounds. A modified client can report plausible scores and level times. Moves are not verified.
- **Username enumeration.** Registration answers `username_taken`, and public profiles exist per username. Login does not reveal which names exist.
- **Thin rate limits.** No limit on registration, reads, room creation or progress writes. Abuse is possible and is not automatically detected.
- **Room details are public by id.** Anyone with a room id can read its members, settings and game state, including password-protected rooms. The password only gates joining. Chat is not public.
- **No moderation tools.** No report or delete for chat messages (chat is only wiped when a room finishes), no account suspension. The owner can kick only while the room waits.
- **Sessions.** A fixed 30-day lifetime, and no screen to review or revoke individual sessions.
- **No secrets in the Worker.** The Worker reads only its D1 and assets bindings. The git-ignored `.dev.vars` file currently lists variables the code does not read. Do not rely on it for anything the code needs.
- **Voice.** Only room members can join or signal, and a signal only reaches an active participant of the same room. Audio is peer-to-peer, so peers see each other's IP addresses (ICE candidates); when the TURN relay is used, audio (DTLS-SRTP encrypted) passes through Cloudflare. TURN credentials are minted per voice session for members only, last 24 hours, and the TURN API token never leaves the Worker. There is no recording, moderation or server-side mute: muting someone is local to the listener. `Permissions-Policy` allows the microphone for this origin only.
- **Collusion and boosting** (two accounts in one room, coordinated losses) are not detected.

Accepted by design: the goal is fair, fun play among coworkers, not resistance to a determined attacker.
