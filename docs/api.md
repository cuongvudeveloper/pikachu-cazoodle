# HTTP API

**Last updated:** 2026-12-05
**Source of truth:** `src/worker/routes/*.ts` (behaviour), `src/worker/http/errors.ts` (status codes), `src/shared/api.ts` (request and response types).

Related: [architecture](architecture.md) (request flow), [security](security.md) (sessions, CSRF, rate limits), [gameplay](gameplay.md) (room rules behind the errors).

## Conventions

- Base path `/api`. Bodies and responses are JSON. Times are epoch milliseconds.
- Auth column: **user** = session cookie required (anonymous gets `401 unauthorized`); **opt** = works anonymously, personalised when logged in; **-** = no session needed. The session cookie is set by register and login.
- Every non-GET request must be same-origin, otherwise `403 csrf` (see [security](security.md#request-protection)).
- Routes that read a body require a JSON object; anything else is `400 invalid_body`. Routes without a body parameter ignore the request body.
- Body limit: 64 KB (`413 payload_too_large`).
- Ids in paths must be positive integers. Anything else is `404 not_found`.
- Unknown `/api` paths return `404 not_found`.
- Error responses are `{ "error": "<code>" }`. The server never sends a `message`.
- Every `/api` response is `Cache-Control: no-store`.

## Route table

### Auth and account

| Method | Path | Auth | Body | Success | Notable errors |
|---|---|---|---|---|---|
| GET | `/api/auth/me` | opt | - | `MeResponse` (`user` or `null`) | - |
| POST | `/api/auth/register` | - | `{ username, password, displayName? }` | `MeResponse` + cookie | `invalid_username`, `invalid_password`, `username_taken`, `invalid_body` |
| POST | `/api/auth/login` | - | `{ username, password }` | `MeResponse` + cookie | `invalid_credentials`, `rate_limited` |
| POST | `/api/auth/logout` | opt | - | `OkResponse`, cookie cleared | - |
| PATCH | `/api/account/profile` | user | `{ displayName?, bio?, avatarColor? }` | `MeResponse` | `invalid_body` |
| POST | `/api/account/avatar` | user | `{ image }`: data URL, `image/webp`, `image/jpeg` or `image/png`, at most 40 KB decoded (the client crops and scales to 256 px first) | `MeResponse` (`avatarUrl` set) | `invalid_image`, `rate_limited`, `invalid_body` |
| POST | `/api/account/avatar/delete` | user | - | `MeResponse` (`avatarUrl: null`) | - |
| POST | `/api/account/password` | user | `{ currentPassword, newPassword }` | `OkResponse` (other sessions revoked) | `wrong_password`, `invalid_password` |
| POST | `/api/account/delete` | user | `{ password }` | `OkResponse` | `wrong_password` |

### Catalogue, profiles, history, rankings

| Method | Path | Auth | Query / body | Success | Notable errors |
|---|---|---|---|---|---|
| GET | `/api/games` | - | - | `GamesResponse` | - |
| GET | `/api/avatars/:id` | - | `v` (ignored; versions the URL) | Picture bytes with the stored `Content-Type` and `Cache-Control: public, max-age=31536000, immutable` | `not_found` (no picture) |
| GET | `/api/users/:username` | opt | - | `ProfileResponse` (stats per game, 10 recent matches) | `not_found` |
| GET | `/api/users/:username/matches` | opt | `game?`, `cursor?` | `MatchListResponse` (20 per page) | `bad_request` (unknown `game`), `not_found` |
| GET | `/api/matches/:id` | opt | - | `MatchDetailResponse` | `not_found` |
| GET | `/api/leaderboard/:gameId` | opt | `period=all\|week` (default `all`) | `LeaderboardResponse` (top 100) | `not_found` (unknown game), `bad_request` (bad period) |
| GET | `/api/stats/overview` | - | - | `OverviewResponse` | - |

A `cursor` is the `nextCursor` of the previous page. A malformed cursor is ignored and the first page is returned.

### Lobby and matchmaking

| Method | Path | Auth | Body | Success | Notable errors |
|---|---|---|---|---|---|
| GET | `/api/rooms` | opt | `game?`, `status?` (`open`, `waiting`, `playing`, `finished`) | `RoomListResponse` | `bad_request` (unknown game or status) |
| POST | `/api/rooms` | user | `CreateRoomBody` | `RoomResponse` | `invalid_body` (incl. unknown `gameId`), `invalid_password`, `locked_in_match` |
| POST | `/api/matchmaking/quick` | user | `{ gameId }` | `RoomResponse` (joined or created) | `invalid_body`, `locked_in_match` |
| GET | `/api/me/room` | user | - | `CurrentRoomResponse` (`locked` flag; rooms where the caller is an eliminated contestant are skipped) | - |

`status=open` is the same as `status=waiting`. Without `status`, the list contains waiting, running and recently finished rooms.

### Room lifecycle

| Method | Path | Auth | Body | Success | Notable errors |
|---|---|---|---|---|---|
| GET | `/api/rooms/:id` | opt | - | `RoomResponse` (read-only for visitors) | `not_found` |
| POST | `/api/rooms/:id/sync` | user | - | `RoomResponse` (heartbeat; every `RoomResponse` carries `chatLastId`, the newest chat id for members, else 0) | `not_member` |
| POST | `/api/rooms/:id/join` | user | `{ password?, asSpectator? }` | `RoomResponse` | `room_full`, `room_finished`, `room_password`, `locked_in_match` |
| POST | `/api/rooms/:id/leave` | user | - | `OkResponse` | `locked_in_match` |
| POST | `/api/rooms/:id/role` | user | `{ role: "player" \| "spectator" }` | `RoomResponse` | `room_not_waiting`, `room_full`, `room_finished`, `not_member` |
| POST | `/api/rooms/:id/ready` | user | `{ ready: boolean }` | `RoomResponse` | `not_player`, `room_not_waiting`, `conflict` |
| POST | `/api/rooms/:id/choice` | user | `{ choice: string \| null }` | `RoomResponse` | `not_supported`, `not_player`, `invalid_choice`, `choice_taken`, `room_not_waiting` |
| PATCH | `/api/rooms/:id/settings` | user (owner) | `SettingsBody` | `RoomResponse` | `not_owner`, `room_not_waiting`, `invalid_body` |
| POST | `/api/rooms/:id/kick` | user (owner) | `{ userId }` | `RoomResponse` | `not_owner`, `room_not_waiting`, `bad_request` (self), `not_member` |
| POST | `/api/rooms/:id/start` | user (owner) | - | `RoomResponse` | `not_owner`, `room_not_waiting`, `min_players`, `players_not_ready`, `conflict` |
| POST | `/api/rooms/:id/forfeit` | user | - (body ignored; also sent as a beacon on page exit) | `OkResponse` | `not_member` |

### In-match actions

| Method | Path | Auth | Body | Success | Notable errors |
|---|---|---|---|---|---|
| POST | `/api/rooms/:id/action` | user | game action (Ludo: `{type:"roll"}` or `{type:"move", horse, die?, dir?}`; Olympia: `answer`, `buzz`, `pick`, `pack`; Cờ tỷ phú: see [games/typhu](games/typhu.md#authority-and-anti-cheat)) | `RoomResponse` | `not_supported` (Pikachu), `not_playing`, `not_player`, `eliminated`, `not_your_turn`, `wrong_phase`, `illegal_move`, `invalid_action`, `game_over`, `conflict`, `rate_limited` |
| POST | `/api/rooms/:id/enter` | user | - | `EnterResponse` (Pikachu boards, first entry only) | `not_supported` (Ludo, Olympia, Cờ tỷ phú), `eliminated`, `not_playing`, `not_player` |
| POST | `/api/rooms/:id/progress` | user | game progress (Pikachu) | `RoomResponse` | `not_supported` (Ludo, Olympia, Cờ tỷ phú), `invalid_action`, `eliminated`, `not_playing`, `not_player` |

Client-authoritative entry and progress are described in [games/pikachu](games/pikachu.md). Server-authoritative actions are described in [games/ludo](games/ludo.md), [games/olympia](games/olympia.md#intents) and [games/typhu](games/typhu.md#authority-and-anti-cheat).

### Chat

| Method | Path | Auth | Body | Success | Notable errors |
|---|---|---|---|---|---|
| GET | `/api/rooms/:id/chat?after=` | user (member) | - | `ChatListResponse` | `not_member`, `room_finished` |
| POST | `/api/rooms/:id/chat` | user (member) | `{ text }` | `ChatPostResponse` | `invalid_body`, `rate_limited`, `not_member`, `room_finished` |
| POST | `/api/rooms/:id/voice/sync` | user (member) | `{ micOn, fresh?, after, signals: [{ to, kind, sdp, ref }] }` (at most 4 signals, `kind` `offer` or `answer`, `sdp` at most 12,000 chars, `ref` the offer's ICE ufrag; `fresh` on a session's first sync forces a new `joinedAt`) | `VoiceSyncResponse` (`participants`, the caller's `signals` with id > `after`) | `invalid_body`, `not_member`, `room_finished`, `not_found`, `voice_quota_exceeded` (503; the caller is also dropped from voice) |
| POST | `/api/rooms/:id/voice/leave` | user | - | `OkResponse` | - |
| GET | `/api/rooms/:id/voice/ice` | user (member) | - | `VoiceIceResponse` (`iceServers` for `RTCPeerConnection`, `relay` true when TURN credentials are included; 20 per 10 min) | `not_member`, `room_finished`, `not_found`, `rate_limited`, `voice_quota_exceeded` (503, monthly TURN cap reached) |

Chat and voice rules are in [gameplay](gameplay.md#chat). A `GET` with `after` at or above the room's newest message id answers `{ messages: [] }` without querying chat.

### Presence and direct messages

| Method | Path | Auth | Body | Success | Notable errors |
|---|---|---|---|---|---|
| GET | `/api/presence` | user | - | `PresenceResponse` (`users`: online `OnlineUser[]` with their open room, `unreadDm`, `serverNow`) | - |
| GET | `/api/dm` | user | - | `DmListResponse` (conversations, newest first, each with `last` message and `unread`) | - |
| GET | `/api/dm/:userId?after=` | user | - | `DmThreadResponse` (`peer`, `messages`; first load returns the newest 50) | `not_found`, `bad_request` (self) |
| POST | `/api/dm/:userId` | user | `{ text }` | `DmPostResponse` | `invalid_body`, `rate_limited`, `not_found`, `bad_request` (self) |
| POST | `/api/dm/:userId/read` | user | `{ upTo? }` (last message id the client displayed; later messages stay unread) | `OkResponse` | `not_found`, `bad_request` (self) |

A user only ever reads their own conversations: every query is scoped to the caller. Rules are in [gameplay](gameplay.md#presence-and-direct-messages).

### Announcements

| Method | Path | Auth | Body | Success | Notable errors |
|---|---|---|---|---|---|
| GET | `/api/announcements` | opt | - | `AnnouncementsResponse` (`announcements`: newest 50 by id, `seenId`: the caller's marker, `null` for visitors) | - |
| POST | `/api/announcements/seen` | user | `{ upTo }` (highest id the client displayed) | `OkResponse` | `invalid_body` |

The marker only moves forward and is capped at the newest existing id. Rows are added in D1 by hand; see [database](database.md#publish-an-announcement).

### Giphy

| Method | Path | Auth | Body | Response | Errors |
|---|---|---|---|---|---|
| GET | `/api/giphy?q=&offset=` | user | - | `GiphyResponse` (`{ gifs: [{ id, url, preview, width, height }] }`) | `giphy_not_configured`, `giphy_error`, `rate_limited`, `invalid_body` |

Proxies Giphy search (`q` 1-50 chars) or trending (empty `q`): 24 results, `rating=pg-13`, `lang=vi`. Only https URLs on the Giphy media hosts are returned. Limit: 30 requests per minute per user. Success is `Cache-Control: private, max-age=60`.

### Solo

| Method | Path | Auth | Body | Success | Notable errors |
|---|---|---|---|---|---|
| POST | `/api/solo/:gameId/results` | user | `SoloResultBody` | `MatchDetailResponse` (unranked history) | `not_found` (unknown game), `not_supported` (no solo mode), `invalid_body` (bounds or plausibility) |

## Status codes

| Status | Used for |
|---|---|
| 200 | Success |
| 400 | Malformed or invalid input, unsupported action for a game |
| 401 | No session where one is required, or invalid credentials |
| 403 | Permission failures: CSRF, wrong password, not owner or member, not your turn, eliminated |
| 404 | Unknown route, id, user, match, room or game |
| 409 | State conflict: room not waiting, room full, locked in a match, name taken, game over |
| 410 | Room finished (`room_finished`) |
| 413 | Body over 64 KB |
| 429 | Rate limited |
| 500 | Unexpected error (`internal`) |

## Error codes

Mapping from `ERROR_STATUS` in `src/worker/http/errors.ts`.

| Code | HTTP | Meaning |
|---|---|---|
| `bad_request` | 400 | Invalid query value, or kicking yourself |
| `invalid_body` | 400 | Body is not a JSON object, fails validation, or a field breaks an app rule |
| `unauthorized` | 401 | Session required, or the session's user no longer exists |
| `forbidden` | 403 | Defined but not raised by current code |
| `not_found` | 404 | Unknown route, id, user, match, room or game |
| `conflict` | 409 | Start roster changed twice, or an action lost the version race three times |
| `rate_limited` | 429 | Login, action, avatar upload, chat or direct-message pacing limit |
| `payload_too_large` | 413 | Body over 64 KB |
| `csrf` | 403 | Cross-origin or missing origin on a non-GET request |
| `internal` | 500 | Unexpected error, or a Pikachu room without stored boards |
| `invalid_credentials` | 401 | Unknown username or wrong password (same answer for both) |
| `username_taken` | 409 | Username already exists (case and look-alike insensitive) |
| `invalid_username` | 400 | Fails username rules |
| `invalid_password` | 400 | Password length out of range (account 6-128, room 6-64) |
| `wrong_password` | 403 | Current password wrong (password change, account delete) |
| `invalid_image` | 400 | Avatar is not a WebP, JPEG or PNG data URL, its bytes do not match the declared type, or it is over 40 KB |
| `room_full` | 409 | Room at 20 members, or no free player seat when switching role |
| `room_not_waiting` | 409 | Lifecycle change attempted after the match started |
| `room_finished` | 410 | Room is over |
| `room_password` | 403 | Missing or wrong room password |
| `locked_in_match` | 409 | Active contestant cannot join, create, quick play or leave |
| `not_owner` | 403 | Owner-only action |
| `not_member` | 403 | Caller is not seated in the room |
| `not_player` | 403 | Spectator used a contestant-only action |
| `min_players` | 409 | Fewer players than the game needs |
| `players_not_ready` | 409 | A contestant other than the owner has not confirmed they are ready |
| `choice_taken` | 409 | Another member holds that character |
| `invalid_choice` | 400 | Choice id not in the game's options |
| `not_playing` | 409 | Room is not running, or the progress window is closed |
| `eliminated` | 403 | Contestant already out, or re-entered a client-authoritative match |
| `invalid_action` | 400 | Malformed action or progress, or implausible progress |
| `illegal_move` | 400 | Ludo move not legal for the current roll; Cờ tỷ phú action breaking a rule or not affordable |
| `wrong_phase` | 400 | Roll sent when a move is due, or the reverse |
| `not_your_turn` | 403 | Ludo, Olympia or Cờ tỷ phú action from a player who may not act now |
| `game_over` | 409 | Action on a finished room |
| `giphy_not_configured` | 503 | `GIPHY_API_KEY` is not set |
| `giphy_error` | 502 | Giphy request failed |
| `not_supported` | 400 | Route not offered by this game (for example chat choice in Pikachu, enter in Ludo, solo in Ludo) |

## Request and response types

Request bodies (`CreateRoomBody`, `SettingsBody`, `SoloResultBody`, ...) and response shapes (`RoomView`, `MatchSummary`, `LeaderboardEntry`, ...) are defined in `src/shared/api.ts`. Notes that the types do not show:

- `POST /api/rooms` accepts any numeric `durationMinutes`. Values outside 5, 10, 15, 20, 25, 30 (plus 0 = no clock for games that allow it, see [gameplay](gameplay.md)) are replaced by the game default. `PATCH /settings` rejects them with `invalid_body` instead. A room without a clock reports `durationMinutes: 0` and `endsAt: null`.
- `RoomView.members[].progress` is redacted for active contestants while the room runs (see [games/pikachu](games/pikachu.md#anti-cheat-checks)).
- `RoomView.gameState` holds the Ludo, Olympia or Cờ tỷ phú state and is `null` for Pikachu. Secrets (including Olympia answers before the reveal) are never returned.
- `OverviewResponse`: `matchesToday` counts matches (solo included) that ended in the last 24 hours. `perGame[].matches` is the all-time total for that game, despite the field name. `liveRooms` counts waiting and playing rooms.
