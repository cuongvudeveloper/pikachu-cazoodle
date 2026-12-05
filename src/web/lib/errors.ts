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
  bad_request: 'Yêu cầu không hợp lệ. Bạn tải lại trang rồi thử lại nhé.',
  invalid_body: 'Thông tin chưa hợp lệ. Bạn kiểm tra lại các ô đã nhập.',
  unauthorized: 'Bạn cần đăng nhập để làm việc này.',
  forbidden: 'Bạn không có quyền làm việc này.',
  not_found: 'Không tìm thấy nội dung này. Có thể nó đã bị xóa.',
  conflict: 'Mọi thứ vừa thay đổi. Bạn thử lại nhé.',
  rate_limited: 'Bạn thao tác hơi nhanh. Đợi một chút rồi thử lại.',
  payload_too_large: 'Nội dung gửi lên quá lớn. Bạn thử bớt lại.',
  csrf: 'Yêu cầu bị chặn vì lý do bảo mật. Bạn tải lại trang rồi thử lại.',
  internal: 'Máy chủ đang gặp sự cố. Bạn thử lại sau ít phút.',
  invalid_credentials: 'Sai tên đăng nhập hoặc mật khẩu. Bạn thử lại nhé.',
  username_taken: 'Tên đăng nhập này đã có người dùng. Bạn chọn tên khác.',
  invalid_username: "Tên đăng nhập dài 3–24 ký tự, chỉ gồm chữ, số và _ . ' - (chỉ ở giữa), không có khoảng trắng.",
  invalid_password: 'Mật khẩu cần dài từ 6 đến 128 ký tự.',
  wrong_password: 'Sai mật khẩu. Bạn thử lại nhé.',
  invalid_image: 'Ảnh không hợp lệ. Bạn chọn ảnh JPG, PNG hoặc WebP.',
  room_full: 'Phòng đã đủ người.',
  room_not_waiting: 'Phòng đã bắt đầu chơi hoặc đã kết thúc.',
  room_finished: 'Phòng này đã kết thúc. Bạn tìm phòng khác ở sảnh.',
  room_password: 'Sai mật khẩu phòng.',
  locked_in_match: 'Bạn đang trong một trận. Hãy chơi xong hoặc rời trận trước đã.',
  not_owner: 'Chỉ chủ phòng mới làm được việc này.',
  not_member: 'Bạn chưa vào phòng này.',
  not_player: 'Chỉ người chơi mới làm được việc này.',
  min_players: 'Chưa đủ người chơi để bắt đầu.',
  players_not_ready: 'Còn người chơi chưa sẵn sàng.',
  choice_taken: 'Đã có người chọn mục này. Bạn chọn mục khác.',
  invalid_choice: 'Lựa chọn này không hợp lệ.',
  not_playing: 'Trận chưa bắt đầu hoặc đã kết thúc.',
  eliminated: 'Bạn đã bị loại khỏi trận này.',
  invalid_action: 'Không thể làm việc này lúc này.',
  illegal_move: 'Không đi được nước này.',
  wrong_phase: 'Chưa đến lúc làm việc này.',
  not_your_turn: 'Chưa đến lượt của bạn.',
  game_over: 'Trận đã kết thúc.',
  not_supported: 'Tính năng này chưa có.',
  giphy_not_configured: 'Tính năng GIF chưa được bật.',
  giphy_error: 'Không tải được GIF. Bạn thử lại sau.',
  voice_quota_exceeded: 'Trò chuyện thoại tạm tắt vì đã dùng hết dung lượng tháng này. Tính năng sẽ mở lại vào tháng sau.',
  network: 'Không kết nối được máy chủ. Bạn kiểm tra mạng rồi thử lại.',
  aborted: 'Yêu cầu đã bị hủy.',
  unknown: 'Có lỗi xảy ra. Bạn thử lại nhé.',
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
