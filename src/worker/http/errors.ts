import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ApiErrorCode } from '../../shared/api'

/** HTTP status of every API error code (exhaustive on purpose). */
export const ERROR_STATUS: Record<ApiErrorCode, ContentfulStatusCode> = {
  bad_request: 400,
  invalid_body: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  payload_too_large: 413,
  csrf: 403,
  internal: 500,
  invalid_credentials: 401,
  username_taken: 409,
  invalid_username: 400,
  invalid_password: 400,
  wrong_password: 403,
  invalid_image: 400,
  room_full: 409,
  room_not_waiting: 409,
  room_finished: 410,
  room_password: 403,
  locked_in_match: 409,
  not_owner: 403,
  not_member: 403,
  not_player: 403,
  min_players: 409,
  players_not_ready: 409,
  choice_taken: 409,
  invalid_choice: 400,
  not_playing: 409,
  eliminated: 403,
  invalid_action: 400,
  illegal_move: 400,
  wrong_phase: 400,
  not_your_turn: 403,
  game_over: 409,
  not_supported: 400,
  giphy_not_configured: 503,
  giphy_error: 502,
  voice_quota_exceeded: 503,
}

/** Thrown anywhere below a route handler; turned into `{ error }` JSON by `app.onError`. */
export class ApiException extends Error {
  readonly code: ApiErrorCode
  readonly status: ContentfulStatusCode

  constructor(code: ApiErrorCode, message?: string) {
    super(message ?? code)
    this.code = code
    this.status = ERROR_STATUS[code]
  }
}

export function fail(code: ApiErrorCode, message?: string): never {
  throw new ApiException(code, message)
}
