# Cazoodle documentation

**Last updated:** 2026-12-05

Start with the [project README](../README.md) for setup, scripts and manual production steps.

| Document | Read it for |
|---|---|
| [architecture.md](architecture.md) | Stack, hard constraints, code layout, request flow, polling cadences, how to add a game |
| [api.md](api.md) | Every HTTP route, auth requirement, body, status code and error code |
| [database.md](database.md) | Tables, relations and deletion rules, constraints, indexes, JSON columns, retention, migrations and resets |
| [gameplay.md](gameplay.md) | Room lifecycle, roles and locks, heartbeats, quick play, chat, match recording, Elo, statistics, leaderboards |
| [games/pikachu.md](games/pikachu.md) | Pikachu rules, settings, scoring, timers, authority model and anti-cheat checks |
| [games/olympia.md](games/olympia.md) | Olympia quiz rounds and scoring, timing, settings, the reused Ludo characters and backdrops, answer grading, question draws, authority model and anti-cheat |
| [games/typhu.md](games/typhu.md) | Cờ tỷ phú board, turns, cards, jail, building, trades, auctions, debt and bankruptcy, settings, timeouts, net-worth ranking, the reused Ludo characters and backdrops, authority model |
| [games/ludo.md](games/ludo.md) | Ludo rules, settings, turns and timeouts, ranking, characters, client presentation (animation order, kicks, forced moves), authority model and anti-cheat |
| [security.md](security.md) | Accounts and sessions, CSRF, headers, rate limits that exist, anti-cheat summary, known limitations |
| [testing.md](testing.md) | The three Vitest projects, how to run them, what they cover, the frozen oracle in `tests/legacy` |

Each topic has one owner document. Other documents link to it rather than repeating it.
