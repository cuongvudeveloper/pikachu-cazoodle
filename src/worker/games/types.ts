// Server side of a game plug-in. The room lifecycle (services/) only talks to this interface and
// never names a game. Hooks use method syntax on purpose (bivariant parameters) so a
// `ServerGame<PikachuSettings>` is assignable to the registry's `ServerGame`.
import type { ApiErrorCode, MemberRole, MemberState, RoomStatus } from '../../shared/api'
import type { GameId, GameMeta, GameSettings } from '../../shared/games/types'

export type Rng = () => number

export interface Contestant {
  userId: number
  username: string
}

/** A room member as the game hooks see it (progress/state parsed from JSON, no secrets). */
export interface MemberSnapshot {
  userId: number
  username: string
  role: MemberRole
  state: MemberState
  choice: string | null
  progress: unknown
  joinedAt: number
  lastSeenAt: number
  lastProgressAt: number | null
  enteredAt: number | null
}

export interface RoomSnapshot {
  id: number
  gameId: GameId
  name: string
  status: RoomStatus
  durationMinutes: number
  startedAt: number | null
  /** startedAt + duration; null while waiting. */
  endsAt: number | null
  endedAt: number | null
  gameState: unknown
  /** Server-only data from `planStart` (never serialized to clients except through `enter`). */
  secret: unknown
  stateVersion: number
  members: MemberSnapshot[]
}

export interface StartPlan {
  /** Stored in rooms.secret_json. */
  secret?: unknown
  /** Stored in rooms.game_state_json (public). */
  gameState?: unknown
  /** Initial state of every contestant. */
  memberState: MemberState
}

export interface StartContext<S extends GameSettings> {
  settings: S
  contestants: Contestant[]
  now: number
  rng: Rng
}

export interface ReconcileContext<S extends GameSettings> {
  db: D1Database
  room: RoomSnapshot
  settings: S
  now: number
}

export interface ReconcileOutcome {
  /** Contestants that are out (disconnected, dropped...). */
  eliminate?: number[]
  /** Replacement public state, if the game changed it. */
  gameState?: unknown
  stateVersion?: number
  /** The game is over by its own rules. */
  finished?: boolean
}

export type ActionResult =
  | { ok: true; gameState: unknown; stateVersion: number; finished: boolean; eliminate: number[] }
  | { ok: false; error: ApiErrorCode; retry?: boolean }

export interface ActionContext<S extends GameSettings> {
  db: D1Database
  room: RoomSnapshot
  settings: S
  actor: MemberSnapshot
  body: unknown
  now: number
  rng: Rng
}

export type EnterResult =
  | { ok: true; boards: unknown }
  | { ok: false; error: ApiErrorCode; eliminate?: number[] }

export interface EnterContext<S extends GameSettings> {
  db: D1Database
  room: RoomSnapshot
  settings: S
  actor: MemberSnapshot
  now: number
}

export type ProgressResult =
  | {
      ok: true
      /**
       * What the hook wrote to the actor's member row. The caller applies it to its in-memory room
       * instead of re-reading the whole room after every progress poll.
       */
      saved?: { progressJson: string; at: number }
    }
  | { ok: false; error: ApiErrorCode; eliminate?: number[] }

export interface ProgressContext<S extends GameSettings> {
  db: D1Database
  room: RoomSnapshot
  settings: S
  actor: MemberSnapshot
  body: unknown
  now: number
}

export interface MatchResult {
  userId: number
  /** 1-based, ties share a placement. */
  placement: number
  score: number
  eliminated: boolean
  details: Record<string, number>
}

export interface ResultsContext<S extends GameSettings> {
  room: RoomSnapshot
  settings: S
}

export interface ForfeitContext<S extends GameSettings> {
  db: D1Database
  room: RoomSnapshot
  settings: S
  actor: MemberSnapshot
  now: number
}

export interface ServerGame<S extends GameSettings = GameSettings> {
  meta: GameMeta
  /**
   * Time after the room finished before the match is recorded (late writes, e.g. Pikachu's final
   * progress sync, are still accepted in that window).
   */
  settleMs: number
  parseSettings(input: unknown): S
  planStart(ctx: StartContext<S>): StartPlan
  /** Lazy, time-driven transitions applied whenever a running room is read. */
  reconcile?(ctx: ReconcileContext<S>): Promise<ReconcileOutcome>
  /** Server-authoritative games: one player intent (version-checked write). */
  handleAction?(ctx: ActionContext<S>): Promise<ActionResult>
  /** Client-authoritative games: a contestant opens the match. */
  enter?(ctx: EnterContext<S>): Promise<EnterResult>
  /** Client-authoritative games: a contestant reports progress. */
  onProgress?(ctx: ProgressContext<S>): Promise<ProgressResult>
  /** A contestant quits a running match. Default: the contestant is eliminated. */
  forfeit?(ctx: ForfeitContext<S>): Promise<{ gameState?: unknown; stateVersion?: number; finished?: boolean }>
  /** Strips what opponents must not see from another contestant's stored progress. */
  redactProgress?(progress: unknown): unknown
  /** Solo mode (hasSolo games): whether a reported result is believable. */
  validateSolo?(result: { score: number; level: number; durationSeconds: number }): boolean
  /** Final standings of a finished room (one entry per contestant). */
  results(ctx: ResultsContext<S>): MatchResult[]
  /** Whether the finished room counts for ratings / leaderboards. */
  isRanked(settings: S, contestantCount: number): boolean
}
