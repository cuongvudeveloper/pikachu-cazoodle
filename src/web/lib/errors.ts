import type { ApiErrorCode } from '../../shared/api'

/** Transport-level failures that never come from the server. */
export type ClientErrorCode = 'network' | 'aborted' | 'unknown'
export type ErrorCode = ApiErrorCode | ClientErrorCode

/** Thrown by the api client for every non-2xx response and for network failures. */
export class ApiRequestError extends Error {
  readonly code: ErrorCode
  readonly status: number
  /** Optional server-provided detail (English, for logs only; the UI shows the Vietnamese mapping). */
  readonly detail?: string

  constructor(code: ErrorCode, status: number, detail?: string) {
    super(detail ?? code)
    this.name = 'ApiRequestError'
    this.code = code
    this.status = status
    this.detail = detail
  }
}

const MESSAGES: Record<ErrorCode, string> = {
  bad_request: 'Yêu cầu không hợp lệ.',
  invalid_body: 'Dữ liệu gửi lên không hợp lệ. Hãy kiểm tra lại các ô nhập.',
  unauthorized: 'Bạn cần đăng nhập để thực hiện thao tác này.',
  forbidden: 'Bạn không có quyền thực hiện thao tác này.',
  not_found: 'Không tìm thấy nội dung bạn yêu cầu.',
  conflict: 'Trạng thái đã thay đổi, hãy thử lại.',
  rate_limited: 'Bạn thao tác quá nhanh. Vui lòng đợi một lát rồi thử lại.',
  payload_too_large: 'Dữ liệu gửi lên quá lớn.',
  csrf: 'Yêu cầu bị từ chối vì lý do bảo mật. Hãy tải lại trang.',
  internal: 'Máy chủ gặp sự cố. Vui lòng thử lại sau.',
  invalid_credentials: 'Tên đăng nhập hoặc mật khẩu không đúng.',
  username_taken: 'Tên đăng nhập này đã có người dùng.',
  invalid_username: "Tên đăng nhập gồm 3-24 ký tự: chữ, số và các ký tự _ . ' - ở giữa, không có khoảng trắng.",
  invalid_password: 'Mật khẩu phải dài từ 6 đến 128 ký tự.',
  wrong_password: 'Mật khẩu không đúng.',
  invalid_image: 'Ảnh không hợp lệ. Hãy chọn ảnh JPG, PNG hoặc WebP.',
  room_full: 'Phòng đã đủ người chơi.',
  room_not_waiting: 'Phòng đã bắt đầu hoặc đã kết thúc.',
  room_finished: 'Phòng này đã kết thúc.',
  room_password: 'Mật khẩu phòng không đúng.',
  locked_in_match: 'Bạn đang trong một trận đấu. Hãy hoàn thành hoặc rời trận trước khi làm việc khác.',
  not_owner: 'Chỉ chủ phòng mới làm được việc này.',
  not_member: 'Bạn không ở trong phòng này.',
  not_player: 'Chỉ người chơi mới làm được việc này.',
  min_players: 'Chưa đủ số người chơi tối thiểu để bắt đầu.',
  choice_taken: 'Lựa chọn này đã có người khác chọn.',
  invalid_choice: 'Lựa chọn không hợp lệ.',
  not_playing: 'Trận đấu hiện không diễn ra.',
  eliminated: 'Bạn đã bị loại khỏi trận này.',
  invalid_action: 'Hành động không hợp lệ.',
  illegal_move: 'Nước đi này không hợp lệ.',
  wrong_phase: 'Chưa đến lúc thực hiện hành động này.',
  not_your_turn: 'Chưa đến lượt của bạn.',
  game_over: 'Trận đấu đã kết thúc.',
  not_supported: 'Tính năng này chưa được hỗ trợ.',
  giphy_not_configured: 'Chưa cấu hình GIF.',
  giphy_error: 'Không tải được GIF. Hãy thử lại sau.',
  network: 'Không thể kết nối tới máy chủ. Hãy kiểm tra mạng và thử lại.',
  aborted: 'Yêu cầu đã bị hủy.',
  unknown: 'Đã có lỗi xảy ra. Vui lòng thử lại.',
}

/** Vietnamese text for an error code. */
export function messageForCode(code: ErrorCode): string {
  return MESSAGES[code] ?? MESSAGES.unknown
}

/** Vietnamese text for any thrown value. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiRequestError) return messageForCode(err.code)
  return MESSAGES.unknown
}

export function isErrorCode(err: unknown, ...codes: ErrorCode[]): boolean {
  return err instanceof ApiRequestError && codes.includes(err.code)
}

export function isAbortError(err: unknown): boolean {
  return (
    (err instanceof ApiRequestError && err.code === 'aborted') ||
    (err instanceof DOMException && err.name === 'AbortError')
  )
}
