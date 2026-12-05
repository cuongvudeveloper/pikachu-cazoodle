// Cờ tỷ phú server hooks. Server-authoritative: the engine (src/shared/games/typhu) holds the rules,
// this file persists the public state with optimistic concurrency (rooms.state_version).
import { secureRng } from '../auth/crypto'
import { advanceTyphuOnTimeout, applyTyphuAction, createTyphuState, dropTyphuPlayer, isTyphuOver, isTyphuState, parseTyphuAction, rankTyphu } from '../../shared/games/typhu/engine'
import { typhuMeta } from '../../shared/games/typhu/meta'
import { parseTyphuSettings } from '../../shared/games/typhu/settings'
import type { TyphuActionError, TyphuSettings, TyphuState } from '../../shared/games/typhu/types'
import type { ApiErrorCode } from '../../shared/api'
import { loadGameStateRow, saveGameState } from '../db/rooms'
import { fail } from '../http/errors'
import type { RoomSnapshot, ServerGame } from './types'

const MAX_RETRIES = 3

const ACTION_ERRORS: Record<TyphuActionError, ApiErrorCode> = {
  invalid_action: 'invalid_action',
  illegal_move: 'illegal_move',
  wrong_phase: 'wrong_phase',
  not_your_turn: 'not_your_turn',
  game_over: 'game_over',
}

interface Snapshot {
  state: TyphuState
  version: number
}

function userIdOf(room: RoomSnapshot, username: string): number | null {
  return room.members.find((m) => m.username === username)?.userId ?? null
}

/** Bankrupt players are out of the match (member state 'eliminated'). */
function eliminatedIds(room: RoomSnapshot, state: TyphuState): number[] {
  const ids: number[] = []
  for (const p of state.players) {
    const id = p.bankrupt ? userIdOf(room, p.username) : null
    if (id !== null) ids.push(id)
  }
  return ids
}

async function reload(db: D1Database, roomId: number): Promise<Snapshot | null> {
  const row = await loadGameStateRow(db, roomId)
  if (!row?.game_state_json) return null
  try {
    const parsed: unknown = JSON.parse(row.game_state_json)
    return isTyphuState(parsed) ? { state: parsed, version: row.state_version } : null
  } catch {
    return null
  }
}

/** Persists `next`; if the version moved on meanwhile, returns whatever is stored now. */
async function saveOrReload(db: D1Database, roomId: number, next: TyphuState, base: Snapshot): Promise<Snapshot> {
  if (await saveGameState(db, roomId, JSON.stringify(next), base.version)) {
    return { state: next, version: base.version + 1 }
  }
  return (await reload(db, roomId)) ?? base
}

export const typhuServer: ServerGame<TyphuSettings> = {
  meta: typhuMeta,
  settleMs: 0,
  parseSettings: parseTyphuSettings,

  planStart({ settings, contestants, now, rng }) {
    const gameState = createTyphuState(settings, contestants.map((c) => c.username), now, rng)
    return { gameState, memberState: 'playing' }
  },

  async reconcile({ db, room, settings, now }) {
    if (!isTyphuState(room.gameState)) {
      console.error(`room ${room.id}: playing room has no usable game state, finishing it`)
      return { finished: true }
    }
    const base: Snapshot = { state: room.gameState, version: room.stateVersion }
    // Players whose user left the room (account deleted) go bankrupt; an expired action is played.
    const names = new Set(room.members.map((m) => m.username))
    let next = base.state
    for (const p of base.state.players) {
      if (!p.bankrupt && !names.has(p.username)) next = dropTyphuPlayer(next, settings, p.username, now)
    }
    next = advanceTyphuOnTimeout(next, settings, now, secureRng())
    const latest = next === base.state ? base : await saveOrReload(db, room.id, next, base)
    return {
      gameState: latest.state,
      stateVersion: latest.version,
      eliminate: eliminatedIds(room, latest.state),
      finished: isTyphuOver(latest.state),
    }
  },

  async handleAction({ db, room, settings, actor, body, now, rng }) {
    if (!isTyphuState(room.gameState)) return { ok: false, error: 'not_playing' }
    const action = parseTyphuAction(body)
    if (!action) return { ok: false, error: 'invalid_action' }
    const result = applyTyphuAction(room.gameState, settings, actor.username, action, now, rng)
    if (!result.ok) return { ok: false, error: ACTION_ERRORS[result.error] }
    if (!(await saveGameState(db, room.id, JSON.stringify(result.state), room.stateVersion))) {
      return { ok: false, error: 'conflict', retry: true }
    }
    return {
      ok: true,
      gameState: result.state,
      stateVersion: room.stateVersion + 1,
      finished: isTyphuOver(result.state),
      eliminate: eliminatedIds(room, result.state),
    }
  },

  async forfeit({ db, room, settings, actor, now }) {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const snap = attempt === 0 && isTyphuState(room.gameState)
        ? { state: room.gameState, version: room.stateVersion }
        : await reload(db, room.id)
      if (!snap) return {}
      const next = dropTyphuPlayer(snap.state, settings, actor.username, now)
      if (next === snap.state) return { gameState: snap.state, stateVersion: snap.version }
      if (await saveGameState(db, room.id, JSON.stringify(next), snap.version)) {
        return { gameState: next, stateVersion: snap.version + 1, finished: isTyphuOver(next) }
      }
    }
    // Eliminating the member row without the player would desync the two: let the client retry.
    return fail('conflict')
  },

  results({ room }) {
    if (!isTyphuState(room.gameState)) {
      return room.members.filter((m) => m.role === 'player').map((m) => ({
        userId: m.userId, placement: 1, score: 0, eliminated: m.state === 'eliminated', details: {},
      }))
    }
    const out = []
    for (const r of rankTyphu(room.gameState)) {
      const userId = userIdOf(room, r.username)
      if (userId === null) continue
      out.push({
        userId,
        placement: r.placement,
        score: r.worth,
        eliminated: r.bankrupt,
        details: { worth: r.worth, cash: r.cash },
      })
    }
    return out
  },

  isRanked() {
    return true
  },
}
