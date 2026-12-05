# Database

**Last updated:** 2026-12-05
**Source of truth:** `migrations/*.sql` (schema, CHECKs, indexes, ON DELETE rules; `0001_init.sql` holds the base schema) and `src/worker/db/*.ts` (queries).

Cloudflare D1 (SQLite). Foreign keys are enforced. All times are INTEGER epoch milliseconds.

## Tables

| Table | Rows are | Notes |
|---|---|---|
| `games` | one per game id | Seeded with `pikachu` and `ludo` (`0001`) `olympia` (`0007`) and `typhu` (`0011`). `rooms`, `matches`, `match_participants` and `user_game_stats` reference it. |
| `users` | an account | `username_key` is the NFKC + lowercase form used for uniqueness. `avatar_updated_at` (migration `0004`) is NULL without a profile picture, otherwise the upload time, used as the picture URL version. `announcements_seen_id` (migration `0009`) is the highest announcement id the user has opened. |
| `user_avatars` | a profile picture | One per user (migration `0004`): `mime` and the image `data` BLOB. Kept apart from `users` so user joins never load image bytes. |
| `sessions` | a login | Keyed by the SHA-256 of the cookie token. |
| `rooms` | a room, all states | Holds settings, game state and (Pikachu) the server-only boards. `no_clock` (migration `0012`) = 1 marks a room without a clock; reads report its duration as 0 and `duration_minutes` keeps a placeholder in range. |
| `room_members` | a seat or spectator slot | Composite key `(room_id, user_id)`. `is_ready` (migration `0005`) is the waiting-room confirmation: every contestant but the owner must set it before the start; a role switch, a duration or rules change, and the start itself clear it. |
| `chat_messages` | a chat line | Per room. |
| `voice_participants` | a member in the room's voice call | Migration `0013`. Composite key `(room_id, user_id)`. `last_seen_at` is the voice heartbeat (a row older than 20 s is ignored); `joined_at` changes on every fresh join so peers rebuild their connection; `mic_on` is shown to the others. |
| `voice_signals` | one WebRTC SDP offer or answer | Migration `0013`. From one participant to another; `ref` is the offer's ICE ufrag; deleted once the recipient acknowledges it, or after 60 s. |
| `turn_usage` | a UTC month of TURN usage | Migration `0016`. Key `month` ('YYYY-MM'). `egress_bytes` is the account's Realtime TURN egress read from the GraphQL Analytics API; `checked_at` is when a Worker last claimed a refresh (every 5 min). Voice closes once `egress_bytes` reaches the cap; see [voice](gameplay.md#voice). |
| `direct_messages` | a private message | Sender to recipient (migration `0002`). |
| `dm_reads` | a read marker | Per `(user_id, peer_id)`: the last peer message id the user has read and a running `unread` counter (incremented on send, recomputed on read and on prune), so the presence poll sums one small row per peer. |
| `matches` | a finished room or a solo run | One row per room (unique `room_id`). |
| `match_participants` | a user in a match | Denormalised `game_id`, `ranked`, `ended_at` for index scans. |
| `user_game_stats` | per user and game | Aggregates and current Elo rating. |
| `announcements` | a site-wide announcement | Migration `0009`, no foreign keys. `title` (1-200 chars) and `body` (plain text, at most 4000) are shown as written. `published_at` defaults to the insert time and is only displayed. Order and the unread badge go by `id`. Inserted by hand; see [Publish an announcement](#publish-an-announcement). |
| `rate_limits` | one hit | Sliding-window counter for login and action limits. |
| `olympia_questions` | a quiz question | Olympia question bank (migration `0006`), no foreign keys. `qid` is the unique source id, `round` is `KD`, `VCNV` or `VD`. `accepted_answers` and `required_keywords` (migration `0008`) are the grading keys. `normalized_question_hashed` and `normalized_answer_hashed` (migration `0015`) are the SHA-256 of the normalized question and answer text, used by the seed to skip duplicates. Loaded from `data/olympia/questions_reviewed.csv`, not by the migration; see [Seed the Olympia questions](#seed-the-olympia-questions). |
| `olympia_seen` | a question a user has seen | Migration `0014`. Key `(user_id, question_id)`, `seen_at` refreshed on every sighting. Olympia draws avoid sightings of the last 30 days; see [question draws](games/olympia.md#question-draws). |

The migration tracking table `d1_migrations` is created by Wrangler, not by the schema.

## Relations and deletion rules

| Column | References | ON DELETE |
|---|---|---|
| `sessions.user_id` | `users.id` | CASCADE |
| `user_avatars.user_id` | `users.id` | CASCADE |
| `rooms.owner_id` | `users.id` | SET NULL (ownership is reassigned by the app) |
| `rooms.game_id` | `games.id` | none (restricted) |
| `room_members.room_id` | `rooms.id` | CASCADE |
| `room_members.user_id` | `users.id` | CASCADE |
| `chat_messages.room_id` | `rooms.id` | CASCADE |
| `chat_messages.user_id` | `users.id` | CASCADE |
| `voice_participants.room_id`, `voice_signals.room_id` | `rooms.id` | CASCADE |
| `voice_participants.user_id`, `voice_signals.from_user`, `to_user` | `users.id` | CASCADE |
| `direct_messages.sender_id`, `recipient_id` | `users.id` | CASCADE |
| `dm_reads.user_id`, `peer_id` | `users.id` | CASCADE |
| `matches.room_id` | `rooms.id` | SET NULL (history survives room deletion) |
| `matches.game_id` | `games.id` | none (restricted) |
| `match_participants.match_id` | `matches.id` | CASCADE |
| `match_participants.user_id` | `users.id` | CASCADE |
| `match_participants.game_id` | `games.id` | none (restricted) |
| `user_game_stats.user_id` | `users.id` | CASCADE |
| `user_game_stats.game_id` | `games.id` | none (restricted) |
| `olympia_seen.user_id` | `users.id` | CASCADE |
| `olympia_seen.question_id` | `olympia_questions.id` | CASCADE |

Account deletion (`deleteUserRow` in `src/worker/db/users.ts`) also deletes, in the same batch, every match whose only participant is the deleted user. Matches with other participants stay, and the deleted user disappears from their participant list.

## CHECK constraints

- `users`: username 3-24 characters; display name 1-30; password hash must start with `pbkdf2$`; avatar colour is `#` plus 6 characters; bio at most 500.
- `rooms`: name 1-60; status in `waiting`, `playing`, `finished`; duration 1-180; `is_quickplay` 0 or 1; a non-waiting room must have `started_at`; `recorded_at` may be set only when the room is `finished`.
- `room_members`: role in `player`, `spectator`; state in `ready`, `playing`, `eliminated`; `progress_json` at most 20,000 characters.
- `user_avatars`: `mime` in `image/webp`, `image/jpeg`, `image/png`; `data` 1-40,960 bytes.
- `chat_messages`, `direct_messages`: text 1-300 characters; a direct message cannot be sent to oneself.
- `voice_participants`: `mic_on` 0 or 1. `voice_signals`: kind in `offer`, `answer`; `sdp` 1-12,000 characters.
- `matches`: mode in `room`, `solo`; `ranked` 0 or 1; duration at least 0.
- `match_participants`: placement at least 1; `eliminated`, `win`, `ranked` are 0 or 1.

The application applies stricter limits (room name 40, room password 6-64, display name 30, bio 200). See [security](security.md#accounts-and-sessions) and [api](api.md).

## Indexes

| Index | Columns | Why |
|---|---|---|
| `idx_sessions_user` | sessions(user_id) | Delete other sessions on password change and account delete. |
| `idx_sessions_expires` | sessions(expires_at) | Purge expired sessions. |
| `idx_rooms_status_game` | rooms(status, game_id, id DESC) | Room list filtered by game, newest first. |
| `idx_rooms_status_id` | rooms(status, id DESC) | Room list across games. |
| `idx_rooms_quick` | rooms(game_id, status, is_quickplay) | Quick-play candidates. |
| `idx_rooms_running` | rooms(started_at) WHERE playing | Find running rooms past their clock. |
| `idx_rooms_unrecorded` | rooms(ended_at) WHERE finished AND unrecorded | Find finished rooms still to record. |
| `idx_rooms_retention` | rooms(ended_at) WHERE finished AND recorded | Find recorded rooms past retention. |
| `idx_rooms_owner` | rooms(owner_id) | Owner lookups and ownership reassignment. |
| `idx_members_user` | room_members(user_id, joined_at DESC) | A user's memberships (lock checks, switching rooms). |
| `idx_members_room_order` | room_members(room_id, joined_at, user_id) | Roster in join order (owner succession, start guard). |
| `idx_chat_room` | chat_messages(room_id, id) | Chat pages by cursor. |
| `idx_chat_user` | chat_messages(user_id) | Cascade delete on account removal. |
| `idx_chat_pacing` | chat_messages(room_id, user_id, created_at) | Per-user pacing check. |
| `idx_voice_participants_user` | voice_participants(user_id) | Cascade delete on account removal. |
| `idx_voice_participants_seen` | voice_participants(last_seen_at) | Retention purge. |
| `idx_voice_signals_to` | voice_signals(room_id, to_user, id) | A participant's inbox by cursor. |
| `idx_voice_signals_from` | voice_signals(from_user) | Cascade delete on account removal. |
| `idx_voice_signals_created` | voice_signals(created_at) | Expiry. |
| `idx_dm_pair` | direct_messages(sender_id, recipient_id, id) | One direction of a conversation (thread reads, retention). |
| `idx_dm_recipient` | direct_messages(recipient_id, sender_id, id) | Inbox side of a conversation and the unread count. |
| `idx_dm_pacing` | direct_messages(sender_id, created_at) | Per-sender pacing check. |
| `idx_matches_game_ended` | matches(game_id, ended_at DESC) | Recent matches per game. |
| `idx_matches_ended` | matches(ended_at) | Matches today (overview). |
| `idx_participants_user` | match_participants(user_id, ended_at DESC, match_id DESC) | A user's history, newest first. |
| `idx_participants_user_game` | match_participants(user_id, game_id, ended_at DESC, match_id DESC) | A user's history for one game. |
| `idx_participants_week` | match_participants(game_id, ranked, ended_at) | Weekly leaderboard. |
| `idx_stats_ranked` | user_game_stats(game_id) WHERE ranked_played > 0 | All-time leaderboard. |
| `idx_rate_limits_key_ts` | rate_limits(key, ts) | Window count per key. |
| `idx_rate_limits_ts` | rate_limits(ts) | Purge of old hits. |
| `idx_olympia_seen_at` | olympia_seen(seen_at) | Purge expired sightings (migration `0014`). |
| `idx_olympia_questions_content_hash` | olympia_questions(normalized_question_hashed, normalized_answer_hashed) | Duplicate check while seeding (migration `0015`). Not unique. |
| `idx_users_last_seen` | users(last_seen_at) | Presence poll: most recently seen users without a table scan (migration `0003`). |

`matches.room_id` is `UNIQUE`. This makes recording a room idempotent (see [gameplay](gameplay.md#match-recording)). Several solo matches may have `NULL`.

## JSON columns

Stored as TEXT. Parsing is defensive: unreadable JSON is treated as absent.

| Column | Shape | Written by |
|---|---|---|
| `rooms.settings_json` | Game settings object with the game's keys (Pikachu: 8 numeric keys; Ludo: 7 keys; Olympia: 3 keys). See the game docs. | Room create, settings patch |
| `rooms.secret_json` | Pikachu: `{ seed: number, boards: number[][][] }` (10 boards, each `(cols+2) x (rows+2)`). Olympia: `OlympiaSecret` `{ qa, subs }` (answers before the reveal, hidden VCNV answers; see [games/olympia](games/olympia.md#state)). Ludo: `NULL`. | Start; Olympia actions and timeouts. Set to `NULL` when the match is recorded. |
| `rooms.game_state_json` | Ludo `LudoState` (`version: 2`, seats, turn, phase, dice, extraTurns, deadline, winner, reason, last 20 log events, moveCount). Olympia `OlympiaState` (`v: 1`, see [games/olympia](games/olympia.md#state)). Cờ tỷ phú `TyphuState` (`v: 1`: players, deeds, phase, dice, piles, auction, debts, trade, last 30 log events, moveCount; see [games/typhu](games/typhu.md)). Pikachu: `NULL`. | Start, Ludo, Olympia and Cờ tỷ phú actions and timeouts |
| `room_members.progress_json` | Pikachu progress: score, level, blood, totalPieces, remainPieces, cols, rows, updatedAt, and optional best, timeLimit, timeLeft, mat, firstSel, lastPath, pathTs. At most 20,000 characters. | Pikachu progress writes |
| `matches.settings_json` | Copy of the room's `settings_json`, or `'{}'` for solo. | Recording |
| `match_participants.details_json` | Object of numbers for display. Pikachu: `{ level }`. Ludo: `{ home, track }`. Olympia: `{ score }`. Solo: `{ level }`. | Recording, solo results |
| `sessions` (no JSON) | `user_agent` text, at most 200 characters, stored for the session list. | Login |

## Retention and sweeps

Nothing runs on a timer. Cleanup happens during requests (see [architecture](architecture.md#request-flow)).

| What | Rule | Where it runs |
|---|---|---|
| Waiting-room members with no heartbeat | Removed after 5 minutes; empty rooms deleted | Room create and quick play (throttled 10 s per isolate); sweep |
| Running rooms past their clock | Finished, `ended_at` = scheduled end | Any read of the room; sweep (up to 10 per run) |
| Running rooms without a clock, no contestant heartbeat for 10 minutes | Finished, `ended_at` = last heartbeat + 10 minutes | Any read of the room; sweep (up to 10 per run) |
| Finished rooms not yet recorded | Recorded; retried for 24 hours by the sweep, and on any read | Any read of the room; sweep (up to 10 per run) |
| Recorded finished rooms | Deleted 14 days after `ended_at`, 100 per run, with their members and chat. Matches stay (`room_id` set to `NULL`). | Sweep, at most once per hour per isolate |
| Expired sessions | Purged | Login, register, hourly sweep |
| `olympia_seen` rows | Sightings 30 days old or older purged | Sweep, at most once per hour per isolate |
| `rate_limits` rows | Rows older than 1 hour purged | 1% of limit checks |
| Chat | Newest 200 kept per room | Each insert |
| Direct messages | Newest 200 kept per conversation (both directions together) | Each insert |
| Chat of a finished room | Wiped on the first member read or post after it finished | Chat routes |
| Voice signals | Deleted when acknowledged (`after`), or 60 s after creation | Each voice sync; hourly sweep |
| Voice participants | Ignored after 20 s without a sync; rows idle for 1 hour deleted. Leaving voice (or a refused sync) deletes the caller's rows. | Voice routes; hourly sweep |

The sweep runs on `GET /api/rooms`, `GET /api/leaderboard/:gameId` and `GET /api/stats/overview`, throttled to once per 5 seconds per isolate. The throttle state is in memory, so each Worker isolate keeps its own.

## Migrations

- Migrations live in `migrations/`, applied in name order. Today there are seventeen: `0001_init.sql`, `0002_direct_messages.sql` (direct messages and read markers), `0003_presence_index.sql` (presence index), `0004_user_avatars.sql` (profile pictures), `0005_member_ready.sql` (waiting-room ready flag), `0006_olympia_questions.sql` (Olympia question bank, schema only), `0007_olympia_game.sql` (registers the `olympia` game) `0008_olympia_accepted_answers.sql` (Olympia grading keys) `0009_announcements.sql` (announcements, the per-user seen marker and the announcements shipped so far) `0010_announce_tran_anh_tin.sql` (announces the Tran Anh Tin character) `0011_typhu_game.sql` (registers the `typhu` game and announces it) `0012_room_no_clock.sql` (the `rooms.no_clock` flag; a column instead of a table rebuild, since dropping `rooms` would cascade to its members, chat and matches), `0013_room_voice.sql` (room voice participants and signals), `0014_olympia_seen.sql` (Olympia seen-question history), `0015_olympia_question_hash.sql` (Olympia question and answer hashes), `0016_turn_usage.sql` (cached monthly TURN egress for the voice cap) and `0017_announce_room_voice.sql` (announces room voice chat). An announcement tied to a release can ship as a migration like `0010`, so it appears with that deploy.
- Apply locally: `npm run db:migrate:local`. Apply to the remote database: `npm run db:migrate:remote`. Both wrap `wrangler d1 migrations apply pikachu-cazoodle`.
- Wrangler records applied files in `d1_migrations`. Do not edit a migration that has already run; add a new numbered file.
- A new game needs a migration that inserts its id into `games`, because `rooms.game_id` references that table. See [architecture](architecture.md#adding-a-game).

### Seed the Olympia questions

`data/olympia/questions_reviewed.csv` (columns `qid,season,match,round,subject,question,answer,accepted_answers,required_keywords`, 21,649 rows; the first seven columns come from <https://lqtue.github.io/olympia-questions/questions.csv>, with reviewed answers) is the source. The seed rejects `accepted_answers` or `required_keywords` with characters other than `A-Z`, `0-9`, `|` and `;`. See [answer grading](games/olympia.md#answer-grading). `scripts/olympia-seed.ts` validates it and writes `.wrangler/olympia-seed.sql`: multi-row `INSERT ... ON CONFLICT (qid) DO UPDATE` statements, each under D1's 100 KB statement limit. Re-running updates rows in place and never duplicates them.

The seed also de-duplicates by content. It stores `normalized_question_hashed` and `normalized_answer_hashed`, and a `qid` that is new to the bank is not inserted when another row has both the same question hash and the same answer hash, whether that row is already in the database or earlier in the same file. A repeated question with another answer is kept. Both texts are compared ignoring case, spacing, Unicode form, double quotes, commas followed by a space and closing `.?:;…` (`normalizeText` in `scripts/olympia-seed.ts`); accents and symbols count. `accepted_answers` is not compared. Two exceptions: `VCNV` rows are always inserted, because each is a numbered row of its match's obstacle, and rows whose `qid` is already in the database are updated and never removed.

Rows inserted before migration `0015` have empty hashes, and new rows are not compared against them. Run `npm run db:hash:olympia:local` (`:remote` for production) once after migrating, before loading a new question file. `scripts/olympia-hash.ts` reads every row from the database, including rows that are in no CSV, and updates those whose hashes are missing or out of date (so also run it after changing `normalizeText`). It reports duplicates but removes nothing. Re-running the seed also hashes the rows of its CSV. To load another file: `node scripts/olympia-seed.ts <file.csv>`, then `npx wrangler d1 execute pikachu-cazoodle --local --file .wrangler/olympia-seed.sql` (`--remote` for production).

```bash
npm run db:migrate:local && npm run db:seed:olympia:local     # local
npm run db:migrate:remote && npm run db:seed:olympia:remote   # production
```

To refresh the bank, replace the CSV and re-run the seed. Rows removed from the CSV are not deleted.

### Publish an announcement

There is no admin page: insert a row directly. Every signed-in user whose seen marker is below the new `id` gets the bell badge on their next poll (within 60 s); visitors keep their marker in the browser.

```bash
npx wrangler d1 execute pikachu-cazoodle --remote --command \
  "INSERT INTO announcements (title, body) VALUES ('Tiêu đề', 'Nội dung, xuống dòng bằng char(10)')"
```

Editing a row's text does not bring the badge back; only a new row does. Deleting a row is safe.

### Reset a database

Use this to replace an old schema (for example the pre-rebuild production database), or to start local development from empty. Resetting deletes all data.

**Local.** Either delete the local D1 state, or drop the tables:

```bash
rm -rf .wrangler/state/v3/d1          # removes all local D1 data for this project
npm run db:migrate:local
```

**Drop all tables (local or remote).** The statements below drop every table, including `d1_migrations`, children before parents. They were run against a scratch local database, then re-migrated successfully.

```sql
DROP TABLE IF EXISTS voice_signals;
DROP TABLE IF EXISTS voice_participants;
DROP TABLE IF EXISTS dm_reads;
DROP TABLE IF EXISTS direct_messages;
DROP TABLE IF EXISTS chat_messages;
DROP TABLE IF EXISTS match_participants;
DROP TABLE IF EXISTS user_game_stats;
DROP TABLE IF EXISTS room_members;
DROP TABLE IF EXISTS matches;
DROP TABLE IF EXISTS rate_limits;
DROP TABLE IF EXISTS olympia_seen;
DROP TABLE IF EXISTS olympia_questions;
DROP TABLE IF EXISTS rooms;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS games;
DROP TABLE IF EXISTS d1_migrations;
```

Run it with:

```bash
npx wrangler d1 execute pikachu-cazoodle --local  --command "<the statements above>"
npx wrangler d1 execute pikachu-cazoodle --remote --command "<the statements above>"   # destroys production data
npm run db:migrate:local      # or db:migrate:remote
```

For the remote database, confirm the target before running the command. Once it has run, the migration recreates an empty schema with no users.

## Query cost on the polled paths

The client polls constantly, so each hot request is kept to few D1 round trips (a batch is one trip) and guarded writes:

- Session load: one batch holding the session/user lookup and the `users.last_seen_at` touch (written at most every 45 s).
- Room read (`loadRoom`): one batch with the room (including the recorded match id and newest chat id as index-seek subqueries) and its members. `sync` adds the guarded member heartbeat (at most every 10 s) to the same batch.
- Pikachu progress: room read, then one guarded `UPDATE`; the actor's row is patched in memory instead of re-reading the room.
- Presence: one batch (online users, their open rooms, unread total). Overview: one batch. Sweep scan: one batch.
- Direct messages: a thread read loads the peer and messages together; a send is a single batch (insert, unread bump, trim, recount).
- Chat read: an idle poll (`after` at or above the room's newest id) runs no chat query.
- Voice sync: one batch (guarded heartbeat upsert, signal inserts, acknowledgement delete, participants, inbox).
