# Ludo (Cờ cá ngựa)

**Last updated:** 2026-12-02
**Source of truth:** `src/shared/games/ludo/` (engine, types, settings, characters, metadata), `src/worker/games/ludo.ts` (server hooks and persistence).
**Authority:** server-authoritative. Clients send intents; the server applies the engine and stores the result.

Platform rules (lifecycle, recording, Elo) are in [gameplay](../gameplay.md). Ludo is always ranked.

The rules are those of the Vietnamese board game as implemented by the reference project the owner chose (kdat21/boardgame-server, `games/co-ca-ngua`). The engine is our own TypeScript. No rule here is invented: every option is a house rule of that game, except the turn time limit and two options added at the owner's request (`allowPass`, `startWithHorse`).

## Board and horses

- 2 to 4 players, 4 horses each. Two players sit opposite each other (seats 0 and 2).
- 15x15 board. Shared track of **56 squares**, 14 per quarter. Seat `s` starts on square `s x 14`. Its **gate** is the last square before its home column (progress 55).
- Each seat has a **home column of 6 steps**.
- Horse progress, relative to its owner:
  - `-1`: in the stable;
  - `0` to `55`: on the track, counted from its own start square (absolute square = `(seat x 14 + progress) mod 56`);
  - `56` to `61`: home steps 1 to 6.
- Horses and turns go counter-clockwise on screen.

## Turns and rolls

- The first player is chosen at random; turns follow seat order and skip eliminated players.
- Dice are fair: each die is 1 to 6, uniform, from the server's secure random source.
- **Exit.** A horse leaves the stable onto its start square with a 6 (setting `exit` `6`) or a 1 or a 6 (`1-6`). An own horse on the start square blocks another exit (one die).
- **Moves.** A die moves one horse exactly that many squares. With two dice each die is its own move, played in any order. A die with no legal move is lost.
- **Extra roll.** A 6 (one die) or a double (two dice) gives another roll, even when nothing could be moved, at most **3 extra rolls in a row**. Then the turn passes.
- **Two dice, double 6.** Two horses can come out, so own horses may share the start square in that mode.
- **No legal move.** The turn passes.

## Capture, passing and home

- **Capture.** Landing exactly on a square holding opponents sends all of them to their stables. Passing over them captures nothing. A horse cannot land on an own horse.
- **Capture on start** (`captureOnStart`, on by default). A horse leaving the stable captures opponents on its start square. When off, an opponent there blocks the exit.
- **Passing.** By default a horse cannot pass any horse in its way, own or opponent, on the track or in the home column. With `jump` on it can; landing rules still apply.
- **Exact home** (`home` `exact`, default): a horse on the track cannot go past its gate (it may stop on it). From the gate a roll of `n` reaches step `n`. From step `k`, only a roll of `k + 1` climbs to step `k + 1`. Step 6 is the end.
- **Free home** (`free`): a horse climbs by its roll, straight from the track too, up to step 6.
- **Reverse** (`reverse`): `off`; `capture` (a horse on the track may move backwards only when that captures); `any`. Never behind the start square, never in the home column.
- **Winning.** The game ends immediately when a player has all 4 horses on home steps 3 to 6. If at most one active player is left, the game also ends.

## Settings

| Key | Label | Values | Default |
|---|---|---|---|
| `exit` | Xuất chuồng | `6`, `1-6` | `6` |
| `jump` | Nhảy qua ngựa khác | boolean | false |
| `home` | Lên chuồng | `exact`, `free` | `exact` |
| `dice` | Xúc xắc | `1`, `2` | `1` |
| `reverse` | Đi lùi | `off`, `capture`, `any` | `off` |
| `captureOnStart` | Xuất chuồng đá ngựa ở cửa | boolean | true |
| `allowPass` | Cho phép không đi | boolean | false |
| `startWithHorse` | Có sẵn 1 ngựa ở cửa | boolean | false |
| `turnSeconds` | Giới hạn thời gian mỗi lượt (giây) | 15-120 (5) | 45 |
| `scene` | Phông nền | `room`, `sea`, `cosmos`, `ubermensch`, `blackpink`, `space`, `snow`, `sakura`, `desert`, `prison`, `hospital`, `haunted`, `tet`, `noel`, `trungthu`, `quockhanh`, `hungvuong`, `phunu`, `nhagiao` | `room` |

`turnSeconds` is a time limit, not a rule. `scene` is cosmetic (added at the owner's request): it picks the 3D backdrop and tints the match page behind the 2D board. The backdrops are a wooden room, a sand island in an animated sea, three concert stages on one shared rig (LED wall, sweeping beams, a crowd of light sticks), a floating asteroid in space, a snowy pine clearing, a cherry blossom garden with stone lanterns and falling petals, and a sunset desert with dunes, cacti and mesas. The concerts are BIGBANG's COSMOS (deep-space blues, a starfield and a ringed planet), G-Dragon's ÜBERMENSCH (black and red, a red sun on the LED wall and a red halo over the stage) and BLACKPINK's BORN PINK (black and pink, pink light sticks and a beating neon heart). Three indoor backdrops (`three/Interiors.tsx`) put the board on a table in a three-walled room with no ceiling, so the orbit camera never clips: a prison cell block (barred cells, bunks, tally marks, swaying bulbs), a hospital ward (beds, IV stands, curtains, a heart monitor with a scrolling trace) and an abandoned house (rotten boards, peeling wallpaper, a boarded window with moonlight, cobwebs, flickering candles and a drifting ghost). Seven holiday backdrops (`three/Holidays.tsx`, labelled "Lễ · …" in the select) celebrate Vietnamese occasions: Tết (`tet`: New Year's Eve in a red courtyard with a "Chúc mừng năm mới" gate, red lanterns, peach and apricot blossoms, kumquat pots, bánh chưng and fireworks), Christmas (`noel`: a decorated tree, presents, pines and snow), Mid-Autumn (`trungthu`: a full moon, star lanterns and mooncakes), National Day 2/9 (`quockhanh`: rows of national flags, a red gate and fireworks), the Hùng Kings' Temple Festival (`hungvuong`: five-colour festival flags, a bronze drum, bánh chưng and bánh giầy before green hills), Women's Day 8/3 and 20/10 (`phunu`: a heart arch, heart balloons and roses) and Teachers' Day 20/11 (`nhagiao`: a blackboard greeting, balloons and the teacher's desk). The client shows the old `concert` value as ÜBERMENSCH. The create-room and waiting-room forms show a live 3D preview under the select (`WebGame.settingPreviews`, rendered by `SettingsForm`). `allowPass` and `startWithHorse` are not from the reference project; they were added at the owner's request.

- **`allowPass`.** In the move phase the current player may send `{type:"pass"}` instead of moving, even with legal moves. It forfeits every unused die of that roll and ends the turn outright: no bonus roll, even after a 6 or a double (otherwise a player could decline a move just to reroll). The no-legal-move and timeout paths are unchanged. The log gets `pass` with reason `skip`. The server refuses it as `illegal_move` when the setting is off. The turn-timeout bot never passes, and the client does not auto-play a forced single move (the player gets the choice).
- **`startWithHorse`.** At match start each seat has horse 0 on its start square (progress 0) and the other three in the stable. Captures, blocking and winning work as usual.

 The match length is the room duration (the reference's timed mode maps to it). Stored values that are missing or invalid fall back to the defaults, and unknown keys are dropped.

## Turns and timeouts

- Each action has a deadline of `turnSeconds`.
- **Timeout.** The player's timeout count goes up and the server plays one whole roll for them (all dice), preferring a capture, then reaching home, leaving the stable, then advancing; backwards only to capture.
- **Dropped.** The third consecutive timeout eliminates the player. The count resets on any accepted action.
- Timeouts run lazily on reads of a running room, one expired roll per read.
- A player whose account is deleted, or who forfeits, is dropped. Eliminated players' horses stay where they are and are ignored for captures and blocking.

## Ranking and results

- **Score.** Điểm chuồng (home) is the sum of the home steps of a player's horses (step 6 is worth 6). Điểm đường (track) is the sum of the progress of horses still on the track. Điểm chuồng counts first, điểm đường breaks ties.
- The winner (all horses on steps 3-6) is placed first. Other active players follow by score, then eliminated players by score. Equal scores share a placement.
- When the room clock ends the match, everyone is ranked by score.
- Result details: `{ home, track }`; the match score is điểm chuồng. The leaderboard metric is rating (see [gameplay](../gameplay.md#leaderboards)).

## Characters

Cosmetic characters (see `characters.ts`). They are unique per room and have no effect on the rules. The 3D board draws a low-poly toy figure per character (`src/web/games/ludo/three/Figures.tsx`; a test checks that every selectable id has one). Figures are static, so each character/colour is merged once into a few meshes (`three/bake.tsx`) to keep draw calls low. In the waiting room the picker shows a large turntable preview of the hovered, focused or chosen character (`CharacterPreview.tsx`, via the generic `WebGame.ChoicePreview` slot; a big badge without WebGL). The roster includes footballers, anime, business, superhero and K-pop picks (G-Dragon, Taeyang, Daesung, T.O.P, Jennie, Jisoo), a second roster of anime, game and folk characters (Goku, Luffy, Conan, Shin-chan, Tanjiro, Gojo, a Pikachu-style mouse, Elsa, Hulk, Black Panther, Joker, Deadpool, Thánh Gióng, Tôn Ngộ Không), team members (Vu Phan, Vuong Pham, Dac Bui, Tran Hung, Thu Doan, Cuong Vu, Thu Thu, Tran Anh Tin: office looks with a name lanyard and a desk prop such as a laptop, mug, phone, clipboard or trophy; Thu Thu holds up an iPhone 18 Pro Max for a selfie; Tran Anh Tin is a white cat with a bell collar and the lanyard), plus the plain horse. Each figure carries the character's trademarks, not just outfit colours: a signature prop or effect (ball, Rasengan, Chidori, shield, hammer, lasso, mic, wine glass, toy car...), facial details (beard, iris colour, eye-smile, grin) and a trademark pose.

## Client presentation

Source: `src/web/games/ludo/`. None of this affects the rules. The server stays the only authority.

- **Views.** A full-screen match with a 2D board or a 3D table (toggle in the header). In 3D the dice are thrown onto the roller's stable, and each stable shows a name plate with the player's name and, below it, the chosen character.
- **Animation order** (`playback.ts`). Accepted states are played one at a time. The next snapshot is shown only after the previous one's dice tumble, horse walk and kick have finished. A snapshot that holds both a roll and its move (a timeout auto-play, or a fast opponent between two polls) is split: dice first, then the walk. While anything is still animating, the viewer cannot roll or move, and move hints stay hidden.
- **Kick ("đá").** The victim stays on its square until the attacker arrives (`kick.ts`). Then a centred card names who kicked whom (with their characters), and the victim flies back to its stable.
- **Guidance.** The turn panel shows a one-line "what to do now" hint on the viewer's own turn (`hudHint` in `TurnHud.tsx`). The header's "Hướng dẫn" button opens `RulesModal.tsx`: controls (roll button or Space/Enter, click a lit horse or a marked target, keys 1-4, 3D camera drag/zoom, toolbar), the basic rules, and the room's active settings. Keep its control list in sync with `Match.tsx`, `Board.tsx` and `Board3D.tsx`.
- **Forced move.** When a roll leaves exactly one legal move, the client plays it automatically shortly after the dice settle (not when `allowPass` is on; then a "Không đi" button and the P key are offered). The server still validates it like any other move.

## Authority and anti-cheat

- The state lives in `rooms.game_state_json`. The shared engine applies every action on the server, and the stored version is checked as an optimistic lock.
- **Dice** come from the server's secure random source. Clients cannot choose a roll.
- **Actions** are exactly `{type:"roll"}`, `{type:"pass"}` (only with `allowPass`) or `{type:"move", horse, die?, dir?}` (`horse` 0-3, `die` 0-1, `dir` 1 or -1) with no other keys. Without `die` the first matching die is used. The server checks the actor, turn and phase, and recomputes legal moves itself.
- A move that is not legal is `illegal_move`; acting out of turn is `not_your_turn`.
- **Version race.** On a conflict the server retries up to three times, then answers `conflict`.
- **Rate limit.** 120 actions per minute per user. See [security](../security.md#rate-limits).
- **Visibility.** The state has no hidden information.

### Known limits

- Timeouts and eliminations are applied when the room is read, so a room with no readers does not move.
