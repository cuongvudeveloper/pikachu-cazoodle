# Gameplay and platform rules

**Last updated:** 2026-12-05
**Source of truth:** `src/worker/services/*.ts` (room lifecycle, play, recording, ratings), `src/worker/db/rooms.ts`, `src/worker/db/matches.ts`, `src/worker/db/chat.ts`.

These rules apply to every game. Game-specific rules are in [games/pikachu](games/pikachu.md), [games/ludo](games/ludo.md), [games/olympia](games/olympia.md) and [games/typhu](games/typhu.md).

## Design principle: no timers

The server runs no background timers. Time-driven transitions (room clock, turn timeouts, stale players, recording) happen lazily when something reads the room: any `GET /api/rooms/:id`, sync, action, progress write, or the sweep described in [database](database.md#retention-and-sweeps). A room nobody reads does not advance. The recorded end time is the scheduled time, not the time of the read.

## Rooms

**Status:** `waiting` -> `playing` -> `finished`.

- A room is created `waiting`. Only the owner can start it.
- Start fixes `started_at`, writes the game's start plan, and seats contestants.
- A running room finishes when any of these happens, whichever comes first:
  - its clock reaches `started_at + duration` (recorded end = the scheduled time);
  - a room without a clock (duration 0, "Không giới hạn"): no contestant has sent a heartbeat for 10 minutes. It ends like a clock end (same ranking), recorded at the last heartbeat plus 10 minutes;
  - the game reports the match over (for example Ludo's finish rule);
  - no active contestant is left through silence. The recorded end is the most recent player heartbeat plus the 90 s stale window, never after the clock. Eliminations made inside a request (a forfeit, a rejected re-entry, a late first entry) end the room at the request time.
- A finished room is read-only, its chat is wiped on the next member access, and its match is recorded (see below).

**Durations.** 5, 10, 15, 20, 25 or 30 minutes, or 0 = "Không giới hạn" (no clock) for the games with a natural end (`unlimitedDuration` in the game metadata: Ludo, Olympia, Cờ tỷ phú; not Pikachu, a timed score race). A room without a clock has `endsAt = null` and ends when the game ends, when no contestant is left, or when every contestant has been gone 10 minutes. On create, any value the game does not allow is replaced by the game's default (Pikachu 10, Ludo 30, Olympia 30, Cờ tỷ phú 30). On settings patch, it is `invalid_body`.

**Capacity.** At most 20 members per room, spectators included. Players are seated up to the game's maximum (Pikachu 20, Ludo 4, Olympia 4, Cờ tỷ phú 6). Anyone joining beyond that becomes a spectator. Joining a running room always seats a spectator.

**Passwords.** Optional, 6-64 characters, trimmed. Required to join in any role. The password only gates joining. Anyone with a room id can still read the room's members, settings and state (see [security](security.md#known-limitations)).

**Owner.** The creator. Only the owner can edit settings, kick, or start. If the owner leaves or the account is deleted, ownership passes to the first remaining contestant, then to the earliest joiner (ties by user id).

**Settings edits and kicks** are allowed only while `waiting`.

## Roles and locks

| Role | Who | Can |
|---|---|---|
| Owner | creator, or successor | everything a member can, plus settings, kick, start |
| Player (contestant) | seated player | take part in the match; choose a character while waiting |
| Spectator | watchers and overflow | read the room and chat |

- Players switch to spectator, and back, only while `waiting`, and the player switch respects the seat cap.
- **Locked contestants.** A player in a running match who is not eliminated cannot join, create, quick play or leave. The API answers `locked_in_match`. `GET /api/me/room` reports `locked`, so the client can route the user back to the match.
- **Eliminated contestants** keep their seat. `leave` returns OK but changes nothing, so their score stays in the standings. They no longer count as being in the room: `GET /api/me/room` skips a running room where the caller is eliminated. A leave or kick that races the start can never remove a contestant of a running room (spectators only).
- **Switching rooms.** Joining or creating a room removes you from any other waiting room, and from spectator seats in running rooms.

## Characters (member choice)

Only games with a `memberChoice` offer it (Ludo, and Olympia and Cờ tỷ phú with the same characters). Options are unique per room. A player without a pick gets the first free option when the match starts.

## Heartbeats, online state and disconnects

- The room page calls `POST /api/rooms/:id/sync` as a heartbeat. The server writes the heartbeat at most every 10 seconds per member.
- A member is shown as **online** when their last heartbeat is within 30 seconds. Pikachu progress writes also count as heartbeats. Ludo actions do not; the room page's sync covers them.
- **Waiting rooms:** a member with no heartbeat for 5 minutes is removed. Empty waiting rooms are deleted.
- **Pikachu running match:** a player silent for more than 90 seconds is eliminated. A player who has not entered the match within 120 seconds of the start is eliminated.
- **Ludo running match:** there is no heartbeat-based elimination. An idle player's turn times out and the server plays for them. See [games/ludo](games/ludo.md#turns-and-timeouts).
- **Forfeit.** A contestant can call `POST /api/rooms/:id/forfeit`. The browser also sends it as a beacon when the page is closed during a match. Pikachu forfeit eliminates the player and keeps the score. Ludo forfeit drops the player's seat. Olympia forfeit eliminates the contestant (see [games/olympia](games/olympia.md#leaving)). Cờ tỷ phú forfeit makes the player bankrupt to the bank (see [games/typhu](games/typhu.md#timeouts-and-leaving)).

Polling cadences for the client are listed in [architecture](architecture.md#polling-cadences).

## Quick play

`POST /api/matchmaking/quick` with a game id:

1. Refuses if the caller is locked in a match.
2. Looks at up to 5 public (no password), waiting, quick-play rooms of that game with a free player seat, fullest first, and joins the first.
3. Otherwise creates a public quick-play room named `Phòng nhanh #<id>` with the game's default duration and settings.

Quick play never starts a match. The owner, who is the creator, still has to start it.

## Chat

- Members only. Visitors get `not_member`.
- Plain text, 1-300 characters after trimming. Line breaks are allowed (CRLF becomes LF, three or more in a row collapse to one blank line); other control characters (U+0000 to U+001F, U+007F) are rejected. The room composer is a textarea: Enter sends, Shift+Enter adds a line, and Enter is ignored while an IME is composing.
- A message may also be `gif:<url>`, where the URL is https on `media.giphy.com`, `mediaN.giphy.com` or `i.giphy.com`; anything else with the `gif:` prefix gets `400 invalid_body`. The client renders it as an image only when the URL passes the same allow-list. The composer also has an emoji picker (inserts at the caret).
- **Pacing:** one message per user per room every 1.5 seconds. Faster posts get `429 rate_limited`.
- **Retention:** the newest 200 messages per room are kept. The first load returns the newest 50, and later loads use `after` to fetch newer messages.
- **Finished rooms:** the next member read or post wipes the chat and returns `410 room_finished`.
- **Layout during a match:** the chat and standings panel never covers the game. On desktop it takes its own column beside the game, and on mobile a strip below it. The game area shrinks to fit (`src/web/pages/room/PlayingView.tsx`). Chat starts open when a match begins; the header chat button or the chat panel's close button hides it.

- **Unread badge:** the room poll (`RoomResponse.chatLastId`, the newest chat id; 0 for non-members) lets the client badge the chat button while the panel is hidden (mobile drawer, closed match panel), without polling the chat itself. The count rises by one per poll that saw a newer id and clears when the chat opens (`src/web/lib/chatUnread.ts`).

## Voice

- Members of an unfinished room (players and spectators) can join the room's voice call from the "Thoại" panel next to the chat (desktop sidebar, mobile chat drawer, match chat panel). Joining asks for the microphone; if it is refused the member still joins and only listens.
- **Mic:** each member turns their own mic on or off (the track is disabled, no renegotiation). Everyone sees who has the mic off.
- **Muting others:** each member can mute or unmute any other participant. It only silences that person on the muting member's device; nobody else is told.
- **Transport:** audio is peer-to-peer WebRTC, a full mesh (fine for the small rooms here). The Worker only relays one SDP offer and one answer per pair through D1 (`POST /voice/sync`, ICE gathered before sending, no trickle); the lower user id makes the offer. Each signal carries `ref`, the offer's ICE ufrag, so an answer to a replaced offer and a redelivered offer are ignored. A new `joinedAt` (fresh join, or 20 s unseen) makes every peer rebuild its link. On joining, the client asks `GET /voice/ice` for its ICE servers: Cloudflare Realtime TURN with 24-hour credentials when `TURN_KEY_ID` and `TURN_KEY_API_TOKEN` are set (port 53 URLs dropped), otherwise, or if the TURN API fails, public STUN only, where a peer behind a strict NAT or firewall cannot connect.
- **Monthly cap:** with `CF_ACCOUNT_ID` and `CF_ANALYTICS_TOKEN` set, the Worker reads the account's TURN egress for the current UTC month from the GraphQL Analytics API (`callsTurnUsageAdaptiveGroups`, billed bytes) and caches it in `turn_usage`. One Worker refreshes it at most every 5 minutes, and each isolate also keeps it for 30 s. Once it reaches `TURN_QUOTA_GB` (default 950 GB, under Cloudflare's free 1,000 GB) `GET /voice/ice` and `POST /voice/sync` answer `503 voice_quota_exceeded`. Sync also drops the caller, so open calls end within seconds and the client shows "Trò chuyện thoại tạm tắt…". Voice reopens on the first day of the next UTC month. A failed refresh keeps the last reading. Without the TURN key or the analytics credentials, nothing is capped. Cloudflare says analytics figures are not billing-grade and its billing month may not start on the 1st, hence the 50 GB margin.
- **Diagnosis:** a peer whose link is not up shows "đang kết nối…", then "không nhận được phản hồi" (the offer/answer exchange did not complete) or "mạng chặn" (exchanged, but no network path). A device that gathers no public STUN address is told its network blocks direct voice. Details go to the browser console under `[voice]`.
- **Lifetime:** the call belongs to the room page, so it survives the waiting-to-playing switch. Leaving voice, leaving the page (a keepalive leave on `pagehide`), leaving the room, or the room finishing ends it; a participant who stops syncing for 20 s drops out. Sync cadence is in [architecture](architecture.md#polling-cadences).

## Presence and direct messages

- **Presence:** `users.last_seen_at` is touched by any authenticated request, at most once per 45 seconds per user. A user is online when seen within 120 seconds (no index: `users` is small). The shell polls `GET /api/presence` (see [architecture](architecture.md#polling-cadences)), which doubles as the heartbeat, so a signed-in open tab is online. The list shows each user's open room (`waiting` or `playing`) or "in the lobby". Capped at 100 users.
- **Direct messages:** 1-to-1, same text rules as room chat (1-300 characters, line breaks only as control characters, `gif:` allow-list). Pacing: one message per sender per second across all conversations. Cannot message yourself (`400 bad_request`); an unknown recipient is `404 not_found`. Retention: newest 200 messages per conversation.
- **Read state:** opening a thread marks the peer's messages read, up to the last id the client displayed (`POST /api/dm/:userId/read`), only while the tab is visible. The total unread count comes with the presence poll and badges the nav icon.
- **Entry points:** the online popover and room member lists (messenger button per user) and profile pages (`Nhắn tin`) open the DM dock (`src/web/components/social/`).

## Match recording

When a room finishes, it becomes exactly one match record with participants, placements, scores and rating changes.

- **Settle window.** A finished room is recorded only once its settle window has passed: 3 seconds after `ended_at` for Pikachu (so the last progress write is accepted), none for Ludo, Olympia and Cờ tỷ phú.
- **Trigger.** Recording happens on the first read of the room after the window, or in the sweep (see [database](database.md#retention-and-sweeps)).
- **Idempotent.** The match insert is guarded by a unique `room_id`, and every statement in the batch is guarded by `recorded_at IS NULL`. Repeated or concurrent attempts write nothing new.
- **Failure.** Errors are logged, and the room stays unrecorded. The next read or sweep retries.
- **Empty rooms.** A finished room with no contestants is marked recorded and gets no match.
- **Standings.** Each game ranks its own contestants (placement 1 is first; ties share a placement). Details are in each game's doc.
- **Win.** A participant wins only if they are the sole placement 1 and there are at least two participants. A tie for first is not a win.

### Ranked or unranked

- Ranked matches update ratings, total scores, best scores, wins and the leaderboards.
- Unranked matches appear in history and update only the play counters (played, time played, last played).
- **Pikachu** is ranked only when every setting is at its default and at least one player reported progress. See [games/pikachu](games/pikachu.md#ranking).
- **Ludo** is always ranked.
- **Cờ tỷ phú** is always ranked.
- **Olympia** is ranked when at least 2 contestants played.
- **Solo** runs are always unranked history.

## Ratings (Elo)

- Every player starts at **1000** per game. Ratings are per game.
- **K = 32.** For each pair of participants, the actual result is 1 for a better placement, 0.5 for a tie, 0 for a worse one. The expected result is `1 / (1 + 10^((R_opponent - R_self) / 400))`.
- A player's change is the sum over all opponents, multiplied by `K / (n - 1)` and rounded, where `n` is the number of participants. So the total swing of a match does not grow with the number of players. Two players at equal rating move by ±16.
- Fewer than two participants means no change.
- Unranked matches change no rating.

## Statistics

Per user and game (`user_game_stats`, shown on profiles):

| Field | Counted for |
|---|---|
| `played` | every match, including solo and unranked |
| `wins` | ranked wins only |
| `rankedPlayed` | ranked matches |
| `bestScore` | highest score in a ranked match or a solo run |
| `totalScore` | sum of scores in ranked matches (solo and unranked do not add to it) |
| `rating` | current Elo, starting at 1000 |
| `totalSeconds` | time in every match |
| `lastPlayedAt` | latest match end |

## Leaderboards

`GET /api/leaderboard/:gameId?period=all|week`. Top 100 entries, competition ranking (ties share a rank). Ties are broken by the secondary metric, then username.

| Period | Population | Sort metric |
|---|---|---|
| `all` | players with at least one ranked match in the game | the game's `rankingMetric` |
| `week` | ranked participations ended in the last 7 days | the same metric, computed over the week |

- `rankingMetric` is `totalScore` for Pikachu and `rating` for Ludo, Olympia and Cờ tỷ phú. It is set in each game's metadata.
- All-time `rating` sorts by current rating. Weekly `rating` sorts by rating gained during the week. The rating column always shows the current rating.
- Weekly `wins` counts ranked wins in the week.

## Solo

Only Pikachu has solo mode. Results are posted by the client and stored as unranked history. The server checks the duration (1 second to 3 hours), the level, and the game's plausibility rules. See [games/pikachu](games/pikachu.md#anti-cheat-checks).
