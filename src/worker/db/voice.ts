import type { VoiceOutgoingSignal, VoiceParticipant, VoiceSignal, VoiceSignalKind } from '../../shared/api'
import { rowsOf } from './util'

/** A participant that has not synced for this long is gone (its client syncs every 1-4 s, even in a hidden tab). */
export const VOICE_STALE_MS = 20_000
/** Undelivered signals older than this are dropped: a peer retries with a fresh offer long before. */
export const VOICE_SIGNAL_TTL_MS = 60_000
/** Incoming signals returned by one sync. */
const SIGNAL_PAGE = 20

export interface VoiceSyncInput {
  roomId: number
  userId: number
  micOn: boolean
  fresh: boolean
  after: number
  signals: VoiceOutgoingSignal[]
  now: number
}

/** null when the caller may not use the room's voice (not a member, room finished or gone). */
export type VoiceSyncResult = { participants: VoiceParticipant[]; signals: VoiceSignal[] } | null

/**
 * Join or heartbeat, relay outgoing signals, acknowledge handled ones and read the room state: one batch.
 * The upsert only happens for a member of an unfinished room; every signal insert re-checks that the
 * sender's row was written by this very batch and that the recipient is an active participant.
 */
export async function syncVoice(db: D1Database, p: VoiceSyncInput): Promise<VoiceSyncResult> {
  const fresh = p.now - VOICE_STALE_MS
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO voice_participants (room_id, user_id, joined_at, last_seen_at, mic_on)
         SELECT ?1, ?2, ?3, ?3, ?4
         WHERE EXISTS (SELECT 1 FROM room_members m INNER JOIN rooms r ON r.id = m.room_id
                       WHERE m.room_id = ?1 AND m.user_id = ?2 AND r.status != 'finished')
         ON CONFLICT (room_id, user_id) DO UPDATE SET
           joined_at = CASE WHEN voice_participants.last_seen_at < ?5 OR ?6 = 1 THEN excluded.joined_at ELSE voice_participants.joined_at END,
           last_seen_at = excluded.last_seen_at,
           mic_on = excluded.mic_on
         RETURNING joined_at`
      )
      .bind(p.roomId, p.userId, p.now, p.micOn ? 1 : 0, fresh, p.fresh ? 1 : 0),
    ...p.signals.map((s) =>
      db
        .prepare(
          `INSERT INTO voice_signals (room_id, from_user, to_user, kind, sdp, ref, created_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?8, ?6
           WHERE EXISTS (SELECT 1 FROM voice_participants WHERE room_id = ?1 AND user_id = ?2 AND last_seen_at = ?6)
             AND EXISTS (SELECT 1 FROM voice_participants WHERE room_id = ?1 AND user_id = ?3 AND last_seen_at >= ?7)
             AND EXISTS (SELECT 1 FROM room_members WHERE room_id = ?1 AND user_id = ?3)`
        )
        .bind(p.roomId, p.userId, s.to, s.kind, s.sdp, p.now, fresh, s.ref)
    ),
    db
      .prepare('DELETE FROM voice_signals WHERE room_id = ?1 AND ((to_user = ?2 AND id <= ?3) OR created_at < ?4)')
      .bind(p.roomId, p.userId, p.after, p.now - VOICE_SIGNAL_TTL_MS),
    // Members only: someone who left the room drops out even before their row goes stale.
    db
      .prepare(
        `SELECT v.user_id, v.joined_at, v.mic_on FROM voice_participants v
         INNER JOIN room_members m ON m.room_id = v.room_id AND m.user_id = v.user_id
         WHERE v.room_id = ?1 AND v.last_seen_at >= ?2
         ORDER BY v.joined_at, v.user_id`
      )
      .bind(p.roomId, fresh),
    db
      .prepare(`SELECT id, from_user, kind, sdp, ref FROM voice_signals WHERE room_id = ?1 AND to_user = ?2 AND id > ?3 ORDER BY id LIMIT ${SIGNAL_PAGE}`)
      .bind(p.roomId, p.userId, p.after),
  ]
  const res = await db.batch(stmts)
  if (rowsOf(res[0]!).length === 0) return null
  const participants = rowsOf<{ user_id: number; joined_at: number; mic_on: number }>(res.at(-2)!).map((r) => ({
    userId: r.user_id,
    joinedAt: r.joined_at,
    micOn: r.mic_on === 1,
  }))
  const signals = rowsOf<{ id: number; from_user: number; kind: VoiceSignalKind; sdp: string; ref: string }>(res.at(-1)!).map((r) => ({
    id: r.id,
    from: r.from_user,
    kind: r.kind,
    sdp: r.sdp,
    ref: r.ref,
  }))
  return { participants, signals }
}

/** Removes the caller from the room's voice, with every signal from or to them. */
export async function leaveVoice(db: D1Database, roomId: number, userId: number): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM voice_participants WHERE room_id = ? AND user_id = ?').bind(roomId, userId),
    db.prepare('DELETE FROM voice_signals WHERE room_id = ?1 AND (from_user = ?2 OR to_user = ?2)').bind(roomId, userId),
  ])
}

/** null when the caller may use the room's voice (a member of an unfinished room), else why not. */
export async function voiceAccess(db: D1Database, roomId: number, userId: number): Promise<'not_found' | 'room_finished' | 'not_member' | null> {
  const row = await db
    .prepare('SELECT r.status, EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = ?2) AS member FROM rooms r WHERE r.id = ?1')
    .bind(roomId, userId)
    .first<{ status: string; member: number }>()
  if (!row) return 'not_found'
  if (row.member !== 1) return 'not_member'
  return row.status === 'finished' ? 'room_finished' : null
}

/** Why a sync was refused: the room is gone, finished, or the caller is not a member. */
export async function voiceRefusal(db: D1Database, roomId: number, userId: number): Promise<'not_found' | 'room_finished' | 'not_member'> {
  const row = await db
    .prepare('SELECT r.status, EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = ?2) AS member FROM rooms r WHERE r.id = ?1')
    .bind(roomId, userId)
    .first<{ status: string; member: number }>()
  if (!row) return 'not_found'
  if (row.member !== 1) return 'not_member'
  return 'room_finished'
}

/** Retention: drops long-stale participants and expired signals (both are already ignored while stale). */
export async function purgeVoice(db: D1Database, now: number): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM voice_participants WHERE last_seen_at < ?').bind(now - 60 * 60_000),
    db.prepare('DELETE FROM voice_signals WHERE created_at < ?').bind(now - VOICE_SIGNAL_TTL_MS),
  ])
}
