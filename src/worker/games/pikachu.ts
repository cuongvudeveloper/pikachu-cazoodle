// Pikachu server hooks. The game is client-authoritative: the server hands out the shared boards on
// the first entry, sanity-checks progress writes and applies the original disconnect rules.
import { pikachuMeta } from '../../shared/games/pikachu/meta'
import { generateMatchBoards, isValidBoards, randomMapSeed } from '../../shared/games/pikachu/board'
import {
  PROGRESS_MIN_INTERVAL_MS,
  checkProgressPlausibility,
  parseStoredProgress,
  redactProgress,
  sanitizeProgress,
} from '../../shared/games/pikachu/progress'
import { rankPikachu } from '../../shared/games/pikachu/ranking'
import { DEFAULT_PIKACHU_SETTINGS, PIKACHU_FIELDS, parsePikachuSettings, type PikachuSettings } from '../../shared/games/pikachu/settings'
import { isDefaultSettings } from '../../shared/games/settings'
import { markMemberEntered, saveMemberProgress, touchMember } from '../db/rooms'
import type { ServerGame } from './types'

/** A contestant silent for longer than this is treated as disconnected (hidden tabs are throttled). */
export const STALE_PLAYER_MS = 90_000
/** A contestant who never opened the match within this long after the start is eliminated. */
export const READY_ENTRY_MS = 120_000
/** A second entry this soon after the first (and before any progress) is a double navigation. */
export const ENTER_IDEMPOTENT_MS = 5_000
/** Progress writes are still accepted this long after the match ended. */
const PROGRESS_GRACE_MS = 3_000

interface PikachuSecret {
  seed: number
  boards: number[][][]
}

function boardsOf(secret: unknown): number[][][] | null {
  const boards = (secret as { boards?: unknown } | null)?.boards
  return isValidBoards(boards) ? boards : null
}

interface EntryState {
  state: string
  progress: unknown
  enteredAt: number | null
}

function isIdempotentReentry(m: EntryState, now: number): boolean {
  return m.state === 'playing' && m.progress === null && m.enteredAt !== null && now - m.enteredAt <= ENTER_IDEMPOTENT_MS
}

async function loadMemberEntry(db: D1Database, roomId: number, userId: number): Promise<EntryState | null> {
  const row = await db
    .prepare('SELECT state, progress_json, entered_at FROM room_members WHERE room_id = ? AND user_id = ?')
    .bind(roomId, userId)
    .first<{ state: string; progress_json: string | null; entered_at: number | null }>()
  return row ? { state: row.state, progress: row.progress_json, enteredAt: row.entered_at } : null
}

export const pikachuServer: ServerGame<PikachuSettings> = {
  meta: pikachuMeta,
  settleMs: PROGRESS_GRACE_MS,
  parseSettings: parsePikachuSettings,

  planStart({ rng }) {
    const seed = randomMapSeed(rng)
    const secret: PikachuSecret = { seed, boards: generateMatchBoards(seed) }
    return { secret, memberState: 'ready' }
  },

  async reconcile({ room, now }) {
    const eliminate: number[] = []
    for (const m of room.members) {
      if (m.role !== 'player') continue
      const silent = m.state === 'playing' && now - m.lastSeenAt > STALE_PLAYER_MS
      const neverEntered = m.state === 'ready' && room.startedAt !== null && now - room.startedAt > READY_ENTRY_MS
      if (silent || neverEntered) eliminate.push(m.userId)
    }
    return eliminate.length > 0 ? { eliminate } : {}
  },

  async enter({ db, room, actor, now }) {
    const boards = boardsOf(room.secret)
    if (!boards) return { ok: false, error: 'internal' }
    if (actor.state === 'eliminated') return { ok: false, error: 'eliminated' }

    if (actor.state === 'ready') {
      if (room.startedAt !== null && now - room.startedAt > READY_ENTRY_MS) {
        return { ok: false, error: 'eliminated', eliminate: [actor.userId] }
      }
      // The state guard makes two simultaneous first entries race-safe: only one wins.
      if (await markMemberEntered(db, room.id, actor.userId, now)) return { ok: true, boards }
      // Lost the race to a simultaneous entry of the same user: judge by the row that won.
      const fresh = await loadMemberEntry(db, room.id, actor.userId)
      if (fresh && isIdempotentReentry(fresh, now)) return { ok: true, boards }
    } else if (isIdempotentReentry(actor, now)) {
      return { ok: true, boards }
    }
    // Entered before (reload or a second tab): the board is client-side, so a re-entry could replay it.
    return { ok: false, error: 'eliminated', eliminate: [actor.userId] }
  },

  async onProgress({ db, room, settings, actor, body, now }) {
    if (actor.role !== 'player') return { ok: false, error: 'not_player' }
    if (actor.state === 'eliminated') return { ok: false, error: 'eliminated' }
    const open =
      room.status === 'playing' ||
      (room.status === 'finished' && room.endsAt !== null && now <= room.endsAt + PROGRESS_GRACE_MS)
    if (!open || room.startedAt === null) return { ok: false, error: 'not_playing' }

    const clean = sanitizeProgress(body, now)
    if (!clean) {
      await touchMember(db, room.id, actor.userId, now)
      return { ok: false, error: 'invalid_action' }
    }
    // Too-frequent writes are ignored without telling the client anything is wrong.
    if (actor.lastProgressAt !== null && now - actor.lastProgressAt < PROGRESS_MIN_INTERVAL_MS) return { ok: true }

    const prev = actor.progress ? parseStoredProgress(actor.progress) : null
    if (!checkProgressPlausibility(prev, clean, now - room.startedAt, settings)) {
      await touchMember(db, room.id, actor.userId, now) // a rejected write still proves the player is alive
      return { ok: false, error: 'invalid_action' }
    }
    const progressJson = JSON.stringify(clean)
    await saveMemberProgress(db, { roomId: room.id, userId: actor.userId, progressJson, now })
    return { ok: true, saved: { progressJson, at: now } }
  },

  redactProgress(progress) {
    const parsed = parseStoredProgress(progress)
    return parsed ? redactProgress(parsed) : null
  },

  results({ room }) {
    const players = room.members
      .filter((m) => m.role === 'player')
      .map((m) => ({
        userId: m.userId,
        username: m.username,
        eliminated: m.state === 'eliminated',
        progress: m.progress ? parseStoredProgress(m.progress) : null,
      }))
    return rankPikachu(players).map(({ item, rank }) => ({
      userId: item.userId,
      placement: rank,
      score: item.progress?.score ?? 0,
      eliminated: item.eliminated,
      details: { level: item.progress?.level ?? 1 },
    }))
  },

  // Solo runs use the default rules; the same pace/score ceilings as room progress apply.
  validateSolo({ score, level, durationSeconds }) {
    return checkProgressPlausibility(null, { level, score, remainPieces: 0 }, durationSeconds * 1000, DEFAULT_PIKACHU_SETTINGS)
  },

  // Like the original leaderboard: only rooms that kept every default rule count.
  isRanked(settings) {
    return isDefaultSettings(PIKACHU_FIELDS, settings)
  },
}
