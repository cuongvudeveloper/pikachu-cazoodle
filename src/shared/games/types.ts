// Game plug-in metadata shared by the Worker and the web client.
//
// A game is registered in THREE places, each a single map entry:
//   1. src/shared/games/index.ts  -> GameMeta (this file's types): identity, limits, settings form.
//   2. src/worker/games/index.ts  -> server hooks (start, actions/progress, reconcile, results).
//   3. src/web/games/index.ts     -> lazy-loaded React component that renders the match.
// Nothing else in the platform (rooms, matchmaking, history, rankings) names a game.
// Pure module: no DOM, no Workers globals.

/** Stable game identifiers. Adding a game extends this union. */
export type GameId = 'pikachu' | 'ludo' | 'olympia' | 'typhu'

export type SettingValue = number | boolean | string
/** Concrete settings are `type` aliases (not interfaces) so they satisfy this index signature. */
export type GameSettings = Record<string, SettingValue>

interface SettingFieldBase {
  /** Key in the stored settings object. */
  key: string
  /** Vietnamese label shown in forms. */
  label: string
  /** Optional Vietnamese help text. */
  help?: string
}

export type SettingField =
  | (SettingFieldBase & { type: 'number'; min: number; max: number; step?: number; default: number })
  | (SettingFieldBase & { type: 'boolean'; default: boolean })
  | (SettingFieldBase & {
      type: 'select'
      options: ReadonlyArray<{ value: string; label: string }>
      default: string
    })

/** Cosmetic per-member pick made in the waiting room (e.g. a Ludo character). */
export interface MemberChoiceOption {
  id: string
  label: string
  /** Short text drawn on the token. */
  badge: string
  /** Hex colour used for the token. */
  color?: string
  /** Game-specific cosmetic key (Ludo: capture animation 'ball' | 'skill' | 'rocket'). */
  effect?: string
}

export interface MemberChoice {
  label: string
  help?: string
  /** True when two members of one room may not hold the same option. */
  unique: boolean
  options: ReadonlyArray<MemberChoiceOption>
}

/**
 * How the match is authoritative:
 *  - 'server': turn-based; clients send intents to POST /api/rooms/:id/action (Ludo, Olympia, Cờ tỷ phú).
 *  - 'client': the browser plays and reports progress to POST /api/rooms/:id/progress, which the
 *    server bounds and plausibility-checks (Pikachu, preserved from the original design).
 */
export type Authority = 'server' | 'client'

export interface GameMeta {
  id: GameId
  /** Vietnamese display name. */
  name: string
  /** One Vietnamese sentence for game cards. */
  tagline: string
  /** Longer Vietnamese description for the game page. */
  description: string
  /** Brand accent of the game card (hex). */
  accent: string
  /** Emoji or short glyph for compact UI. */
  icon: string
  minPlayers: number
  maxPlayers: number
  /** Preselected match length in minutes (must be in ALLOWED_DURATIONS). */
  defaultDurationMinutes: number
  authority: Authority
  /** True when the game has an offline single-player mode (Pikachu solo). */
  hasSolo: boolean
  /** Rules shown on the game page, Vietnamese, one bullet per entry. */
  rules: ReadonlyArray<string>
  /**
   * What the leaderboard orders by: 'rating' (Elo from ranked matches) or 'totalScore' (sum of
   * scores from ranked matches; Pikachu keeps its original leaderboard semantics this way).
   */
  rankingMetric: 'rating' | 'totalScore'
  fields: ReadonlyArray<SettingField>
  memberChoice?: MemberChoice
}

/** Match lengths a room may use, in minutes. */
export const ALLOWED_DURATIONS = [5, 10, 15, 20, 25, 30] as const
export const DEFAULT_DURATION = 10
