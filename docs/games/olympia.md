# Olympia (Đường lên đỉnh Olympia)

**Last updated:** 2026-12-05
**Source of truth:** `src/shared/games/olympia/` (engine, answer grading, types, settings, metadata), `src/worker/games/olympia.ts` (server hooks and persistence), `src/worker/db/olympia.ts` (question draws and seen-question history).
**Authority:** server-authoritative. Clients send intents; the server draws the questions, grades the answers and stores the result.

Platform rules (lifecycle, recording, Elo) are in [gameplay](../gameplay.md). The question bank table and its seeding are in [database](../database.md#seed-the-olympia-questions).

The format is the TV show's current one, as the bank's newest season (26) records it: Khởi động with an individual part (`KD-A<n>.1` to `.6`) and a shared buzzer part (`KD-B.1` to `.12`), Vượt chướng ngại vật rows `VCNV-1` to `-4` plus an optional centre tile `VCNV-5`, and Về đích. The bank has no Tăng tốc questions, no obstacle keywords and no 20/30 values for Về đích, so:

- there is **no Tăng tốc round**;
- the **obstacle keyword is not played** (VCNV is the rows and the centre tile only);
- Về đích questions are drawn at random and take the value the contestant picked.

Answers are typed instead of spoken and graded by the server (see [Answer grading](#answer-grading)), and the questions of a contestant's own turn are balanced by subject (see [Subjects](#subjects)). Nothing else departs from the show.

## Players and match

- 1 to 4 contestants, in seat order (the order they were seated). Ranked when at least 2 played.
- The match runs Khởi động (individual, then shared), Vượt chướng ngại vật, Về đích, then ends.
- Every question is drawn once per match (`used` lists the drawn ids). Across matches, draws avoid what the contestants saw recently (see [Question draws](#question-draws)).
- The room clock still applies (default 30 minutes): when it runs out, standings are taken as they are.

## Rounds

| Round | Who answers | Scoring |
|---|---|---|
| Khởi động, individual | Each contestant in turn, 6 questions, alone | +10 right, 0 wrong or silent |
| Khởi động, shared | 12 questions; the first contestant to buzz | +10 right, -5 wrong or silent |
| Vượt chướng ngại vật | The chooser (rotating) picks one of rows 1-4; every contestant answers each row at once, hidden from the others. The centre tile comes last, if the bank has one | +10 per right answer. A row with a right answer opens, otherwise it closes |
| Về đích | Each contestant in turn picks a pack of 3 questions, each 20 or 30 points, and may put the Ngôi sao hy vọng on one | Right: + value (x2 with the star). Wrong or silent: 0, or - value with the star |
| Về đích steal | After a wrong or silent answer the others may buzz | Right: + value, taken from the contestant unless a starred miss already cost it (the contestant loses the value once). Wrong or silent: - half the value |

- A VCNV row ends early once every active contestant has submitted; an answer can be changed until then.
- The pack is picked before the first question (the star is placed with it). An unpicked pack defaults to 20/20/20 with no star.
- Ranking: contestants still in the match first, then by score. Equal scores share a placement (the show's tie-break question is not played).

## Timing

| Phase | Length | Notes |
|---|---|---|
| Round card (`intro`) | 4 s | |
| Answer (`ask`, `answer`) | `answerSeconds` (10-60, default 20) | A 30-point Về đích question gets 5 s more, as on the show |
| Buzzer open (`buzz`) | `buzzSeconds` (3-20, default 8) | |
| Pick a row or a pack (`pick`) | 20 s | Then the first hidden row, or the default pack |
| Reveal | 5 s | Answer and every attempt shown |

`answerSeconds` and `buzzSeconds` are time limits for typing, not rules. Intents arriving up to 1 s after a deadline (`GRACE_MS`) are still accepted, for network latency. Transitions are lazy: the first request after a deadline (any room read or the client's refresh at the deadline) applies every due timeout.

## Settings

| Key | Type | Default | Meaning |
|---|---|---|---|
| `answerSeconds` | number 10-60, step 5 | 20 | Time to type an answer |
| `buzzSeconds` | number 3-20 | 8 | Time the buzzer stays open |
| `scene` | select | `room` | Stage backdrop: the same options as the Ludo `scene` setting (reused field) |

## Characters and stage

The member choice is the Ludo character list (`LUDO_CHARACTERS`), unique per room. The match draws a 3D stage (`src/web/games/olympia/Stage3D.tsx`) that reuses the Ludo table's look: sky, fog, lights and dust from `ludo/three/Scenery`, the chosen backdrop from `ludo/three/Backdrops`, and each contestant's figure from `ludo/three/Figures` standing on the stage floor (no desk in front, so nothing hides it) with a name-and-score plate at its feet. The waiting-room previews (character turntable, backdrop) are the Ludo components. Without WebGL the match shows flat podium cards on the scene's gradient.

## Answer grading

`isCorrectAnswer` in `src/shared/games/olympia/answer.ts`, against two reviewed columns of the bank:

- `accepted_answers`: `|`-separated forms written in `A-Z` and `0-9` only (`THATGIAKIEMCHUNG|KIEMCHUNGTHATGIA|TGKC`).
- `required_keywords` (566 rows, otherwise empty): `;`-separated groups, each a `|`-separated list of alternatives (`COLAI|GIANNO;DUT|NHIET` means one of `COLAI`/`GIANNO` and one of `DUT`/`NHIET`).

The guess is reduced to `A-Z` and `0-9`: accents removed, `đ` becomes `D`, uppercase, everything else dropped (`Nguyễn Đình Thi!` → `NGUYENDINHTHI`). It is right when it equals one accepted form (`==`, no typo tolerance), or when it contains a keyword of every group. Keywords are an alternative, not an extra condition: 739 accepted forms (`SEV`, `ASIAD2026`) do not contain their row's keywords. A row with no accepted forms (and games saved before migration `0008`) falls back to the normalized display answer.

## State

`OlympiaState` (`rooms.game_state_json`, public) holds the players and scores, `round` (`KD1`, `KD2`, `VCNV`, `VD`), `phase` (`intro`, `pick`, `ask`, `buzz`, `answer`, `reveal`, `over`), `deadline`, `seq` (bumped on every change), `turn`, `index`, the current `question` (text, subject, VD value and star, VCNV row), `buzzer`, `submitted`, `attempts`, the `answer` (reveal only), the VCNV `rows` (tile counts; the answer once played), the VD `pack` and `starAt`, `used`, and `turnSubjects` (the subjects asked to each contestant in the current KD1 or VD part).

`OlympiaSecret` (`rooms.secret_json`, server only) holds `qa` (subject, text, answer, accepted forms and keywords of the current question and of the unplayed VCNV rows) and `subs` (the hidden VCNV answers of the current row). Both halves are read together and written with one version-guarded `UPDATE` (`loadGameAndSecretRow`, `saveGameAndSecret`).

When the engine needs a question it leaves `question` null (or the VCNV rows empty); `needOf` names the round, the server draws from the bank and calls `provideQuestion` / `provideObstacle`. An empty bank skips VCNV and ends the match in any other round (logged).

## Question draws

A draw avoids what any contestant still in the match saw in the last 30 days (`SEEN_COOLDOWN_MS`). When every candidate was seen, the one seen longest ago is reused, so history never skips a round or ends a match.

`drawQuestion` (KD, VD) picks uniformly at random: within the table's id range (re-read every minute), it looks up a batch of random ids (8 for KD, 24 for VD) and takes the first row of the round that is neither used in this match nor seen, up to 3 batches. If every row those batches found was seen, it reuses the oldest of them. If they found no row of the round at all, it falls back to the first row after a random id that is not used in this match, ignoring history. A draw limited by [subject](#subjects) uses up to 4 batches, of 1, 4, 16 and 64 times that size.

D1 limits rows read, so a batch is looked up by primary key: the filter is written `+round = ?` to keep SQLite off the round index, which would walk the whole round. The id range is read with one `MIN` and one `MAX` subquery, because asking for both in one select scans the table. A draw without a subject limit normally reads a few dozen rows; one aimed at a single small subject can read some thousands. `tests/worker/olympia-draw-cost.test.ts` guards this.

`drawObstacle` reads every VCNV row and groups them by season and match. A match with fewer than two numbered rows is never played. It picks at random among the matches with no row seen, else the one seen longest ago (by the latest sighting of any of its rows).

### Subjects

In the two parts played in turns, Khởi động individual (6 questions) and Về đích (3), a contestant should not get a subject twice in their turn, and all contestants should get the same subjects. The set of the part is the first distinct subjects asked in it, as many as a turn has questions: normally those of the first turn, which are drawn in the bank's own proportions. Later contestants get that set in random order. If an earlier turn was cut short, the next one completes the set. The shared parts (Khởi động shared, the obstacle) have no subject rule.

`subjectWishOf` (engine) tells the draw what the contestant on stage already had (`taken`) and which subjects of the set they still lack (`wanted`). No rule ever skips a question; the draw weighs, strongest first:

1. never a question already used in the match;
2. no subject the contestant already had in this turn;
3. a question no contestant still in the match saw in the last 30 days;
4. a subject of the part's set.

So when the wanted subjects hold only seen questions, the contestant gets an unseen one of another subject new to them, and a subject repeats only when the round has no other left. A wanted subject that no batch hits (the bank has two English Về đích questions) is read whole through the `(round, subject)` index.

### Seen questions

Each newly drawn question (all rows of an obstacle at once) is recorded in `olympia_seen` for the contestants still in the match, and for anyone else in the room (spectator or eliminated contestant) who polled in the last 90 s (`STALE_PLAYER_MS`). Those watchers' history is avoided in their own later matches, but never filters the current room's draws. The rows are written in the same batch as the state, so a draw that loses the version race records nothing. Sightings are per question id: a text the bank holds twice counts as two questions.

## Intents

`POST /api/rooms/:id/action` bodies:

| Body | Allowed when | Errors |
|---|---|---|
| `{type:"answer", text}` (1-200 chars after trimming) | `ask` for the contestant on stage (KD individual, VD) or anyone (VCNV); `answer` for the buzzer | `not_your_turn`, `wrong_phase`, `invalid_action` |
| `{type:"buzz"}` | `buzz` with a question; in VD not the contestant on stage | `not_your_turn`, `wrong_phase` |
| `{type:"pick", row}` (1-4) | VCNV `pick`, the chooser, a hidden row | `not_your_turn`, `wrong_phase`, `invalid_action` |
| `{type:"pack", values:[v,v,v], star}` (v 20 or 30, star 0-2 or null) | VD `pick`, the contestant on stage | `not_your_turn`, `wrong_phase`, `invalid_action` |

## Leaving

Forfeit (or a deleted account) eliminates the contestant. With two or more contestants, the match ends when at most one is left. Otherwise, if the leaver was answering, picking or holding the buzzer, that phase times out at once; in VCNV the row ends if everyone left has answered, and in Về đích a contestant who leaves while picking loses the rest of their turn (no pack is played).

## Authority and anti-cheat

- The server owns the question draw, the answers, the clock and the scores; the client only sends intents.
- Answers never reach clients before the reveal: they live in `rooms.secret_json`, which is cleared when the match is recorded. Hidden VCNV answers are stored there too, so others see only who has submitted.
- Late intents beyond the grace window are refused.
- Known limitation: the bank is public (see [database](../database.md#seed-the-olympia-questions)), so a contestant can search for a question's text during the answer time. This is accepted for a casual site.
