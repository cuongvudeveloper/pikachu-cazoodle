// "Đường lên đỉnh Olympia" server hooks. Server-authoritative: the engine
// (src/shared/games/olympia) holds the rules; this file draws questions from the bank, keeps the
// answers and the hidden VCNV submissions in rooms.secret_json, and persists both halves with
// optimistic concurrency (rooms.state_version).
//
// Draws avoid what the contestants still in the match saw recently. Whoever is watching a new
// question (contestants, plus spectators and eliminated players still polling) gets it recorded.
import { secureRng } from '../auth/crypto'
import {
  advanceOnTimeout,
  applyOlympiaAction,
  bankExhausted,
  createOlympiaGame,
  dropOlympiaPlayer,
  GRACE_MS,
  isOlympiaOver,
  isOlympiaState,
  needOf,
  parseOlympiaAction,
  provideObstacle,
  provideQuestion,
  rankOlympia,
  readOlympiaSecret,
  subjectWishOf,
  type OlympiaGame,
} from '../../shared/games/olympia/engine'
import { olympiaMeta } from '../../shared/games/olympia/meta'
import { parseOlympiaSettings } from '../../shared/games/olympia/settings'
import type { OlympiaActionError, OlympiaSettings, OlympiaState } from '../../shared/games/olympia/types'
import type { ApiErrorCode } from '../../shared/api'
import { drawObstacle, drawQuestion, recordSeenStatement } from '../db/olympia'
import { loadGameAndSecretRow, saveGameAndSecret } from '../db/rooms'
import { parseJsonSafe } from '../db/util'
import { fail } from '../http/errors'
import { STALE_PLAYER_MS } from './pikachu'
import type { RoomSnapshot, Rng, ServerGame } from './types'

const MAX_RETRIES = 3
/** Bank draws one call may make (a phase change needs at most one; this is a safety bound). */
const MAX_DRAWS = 4

const ACTION_ERRORS: Record<OlympiaActionError, ApiErrorCode> = {
  invalid_action: 'invalid_action',
  wrong_phase: 'wrong_phase',
  not_your_turn: 'not_your_turn',
  game_over: 'game_over',
}

interface Loaded {
  game: OlympiaGame
  version: number
}

function userIdOf(room: RoomSnapshot, username: string): number | null {
  return room.members.find((m) => m.username === username)?.userId ?? null
}

function playerIds(room: RoomSnapshot, state: OlympiaState, eliminated: boolean): number[] {
  const ids: number[] = []
  for (const p of state.players) {
    const id = p.eliminated === eliminated ? userIdOf(room, p.username) : null
    if (id !== null) ids.push(id)
  }
  return ids
}

/** Who sees a new question: the contestants still in, and anyone else in the room still polling. */
function viewerIds(room: RoomSnapshot, state: OlympiaState, now: number): number[] {
  const polling = room.members.filter((m) => now - m.lastSeenAt <= STALE_PLAYER_MS).map((m) => m.userId)
  return [...new Set([...playerIds(room, state, false), ...polling])]
}

async function load(db: D1Database, roomId: number): Promise<Loaded | null> {
  const row = await loadGameAndSecretRow(db, roomId)
  const state = parseJsonSafe(row?.game_state_json ?? null)
  if (!row || !isOlympiaState(state)) return null
  return { game: { state, secret: readOlympiaSecret(parseJsonSafe(row.secret_json)) }, version: row.state_version }
}

/** Saves both halves of `next` and, in the same transaction, who saw the questions drawn since `base`. */
async function save(db: D1Database, room: RoomSnapshot, base: Loaded, next: OlympiaGame, now: number): Promise<boolean> {
  const drawn = next.state.used.slice(base.game.state.used.length)
  const seen = drawn.length
    ? [recordSeenStatement(db, { roomId: room.id, version: base.version, userIds: viewerIds(room, next.state, now), questionIds: drawn, now })]
    : []
  return saveGameAndSecret(db, room.id, JSON.stringify(next.state), JSON.stringify(next.secret), base.version, seen)
}

/** Applies due timeouts and draws whatever the engine waits for from the bank. */
async function fulfil(db: D1Database, room: RoomSnapshot, game: OlympiaGame, settings: OlympiaSettings, now: number, rng: Rng): Promise<OlympiaGame> {
  let g = advanceOnTimeout(game, settings, now)
  for (let i = 0; i < MAX_DRAWS; i++) {
    const need = needOf(g.state)
    if (!need) break
    const history = { userIds: playerIds(room, g.state, false), now }
    if (need === 'VCNV') {
      const rows = await drawObstacle(db, g.state.used, rng, history)
      g = rows ? provideObstacle(g, rows, now) : bankExhausted(g, now)
    } else {
      const q = await drawQuestion(db, need, g.state.used, rng, history, subjectWishOf(g.state))
      if (!q) console.error(`olympia: the question bank has no ${need} question left`)
      g = q ? provideQuestion(g, q, settings, now) : bankExhausted(g, now)
    }
    g = advanceOnTimeout(g, settings, now)
  }
  return g
}

/** Nothing is due: no timeout, no draw, no departed contestant. */
function isQuiet(room: RoomSnapshot, state: OlympiaState, now: number): boolean {
  const names = new Set(room.members.map((m) => m.username))
  return (
    (state.phase === 'over' || (now < state.deadline + GRACE_MS && needOf(state) === null)) &&
    state.players.every((p) => p.eliminated || names.has(p.username))
  )
}

export const olympiaServer: ServerGame<OlympiaSettings> = {
  meta: olympiaMeta,
  settleMs: 0,
  parseSettings: parseOlympiaSettings,

  planStart({ contestants, now }) {
    const game = createOlympiaGame(contestants.map((c) => c.username), now)
    return { gameState: game.state, secret: game.secret, memberState: 'playing' }
  },

  async reconcile({ db, room, settings, now }) {
    if (!isOlympiaState(room.gameState)) {
      console.error(`room ${room.id}: playing room has no usable game state, finishing it`)
      return { finished: true }
    }
    if (isQuiet(room, room.gameState, now)) {
      return { gameState: room.gameState, stateVersion: room.stateVersion, eliminate: playerIds(room, room.gameState, true), finished: isOlympiaOver(room.gameState) }
    }
    const rng = secureRng()
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const base = await load(db, room.id)
      if (!base) return { finished: true }
      const names = new Set(room.members.map((m) => m.username))
      let next = base.game
      // Contestants whose user left the room (account deleted) are dropped.
      for (const p of base.game.state.players) {
        if (!p.eliminated && !names.has(p.username)) next = dropOlympiaPlayer(next, p.username, now)
      }
      next = await fulfil(db, room, next, settings, now, rng)
      const changed = next !== base.game
      if (!changed || (await save(db, room, base, next, now))) {
        const version = changed ? base.version + 1 : base.version
        return { gameState: next.state, stateVersion: version, eliminate: playerIds(room, next.state, true), finished: isOlympiaOver(next.state) }
      }
    }
    // Another request is moving the match on; the next read picks up its result.
    return {}
  },

  async handleAction({ db, room, settings, actor, body, now, rng }) {
    const action = parseOlympiaAction(body)
    if (!action) return { ok: false, error: 'invalid_action' }
    const base = await load(db, room.id)
    if (!base) return { ok: false, error: 'not_playing' }
    const result = applyOlympiaAction(base.game, settings, actor.username, action, now)
    if (!result.ok) return { ok: false, error: ACTION_ERRORS[result.error] }
    const next = await fulfil(db, room, result.game, settings, now, rng)
    if (!(await save(db, room, base, next, now))) return { ok: false, error: 'conflict', retry: true }
    return {
      ok: true,
      gameState: next.state,
      stateVersion: base.version + 1,
      finished: isOlympiaOver(next.state),
      eliminate: playerIds(room, next.state, true),
    }
  },

  async forfeit({ db, room, actor, now }) {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const base = await load(db, room.id)
      if (!base) return {}
      const next = dropOlympiaPlayer(base.game, actor.username, now)
      if (next === base.game) return { gameState: base.game.state, stateVersion: base.version }
      if (await save(db, room, base, next, now)) {
        return { gameState: next.state, stateVersion: base.version + 1, finished: isOlympiaOver(next.state) }
      }
    }
    // Eliminating the member row without the contestant would desync the two: let the client retry.
    return fail('conflict')
  },

  results({ room }) {
    if (!isOlympiaState(room.gameState)) {
      return room.members.filter((m) => m.role === 'player').map((m) => ({
        userId: m.userId, placement: 1, score: 0, eliminated: m.state === 'eliminated', details: {},
      }))
    }
    const out = []
    for (const r of rankOlympia(room.gameState)) {
      const userId = userIdOf(room, r.username)
      if (userId === null) continue
      out.push({ userId, placement: r.placement, score: r.score, eliminated: r.eliminated, details: { score: r.score } })
    }
    return out
  },

  isRanked(_settings, contestantCount) {
    return contestantCount >= 2
  },
}
