// Client-side mirror of the server's account rules (hint only; the server is authoritative).
export const USERNAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}_.'-]{1,22}[\p{L}\p{N}]$/u
export const PASSWORD_MIN = 6
export const PASSWORD_MAX = 128
export const ROOM_PASSWORD_MIN = 6
export const ROOM_PASSWORD_MAX = 64
export const CHAT_MAX = 300

export function validateUsername(value: string): string | null {
  const v = value.trim()
  if (!v) return 'Hãy nhập tên đăng nhập.'
  if (!USERNAME_RE.test(v)) {
    return "Tên đăng nhập dài 3–24 ký tự, chỉ gồm chữ, số và _ . ' - (chỉ ở giữa), không có khoảng trắng."
  }
  return null
}

export function validatePassword(value: string): string | null {
  if (!value) return 'Hãy nhập mật khẩu.'
  if (value.length < PASSWORD_MIN || value.length > PASSWORD_MAX) {
    return `Mật khẩu cần dài từ ${PASSWORD_MIN} đến ${PASSWORD_MAX} ký tự.`
  }
  return null
}

/** Empty is allowed (public room). */
export function validateRoomPassword(value: string): string | null {
  if (!value) return null
  if (value.length < ROOM_PASSWORD_MIN || value.length > ROOM_PASSWORD_MAX) {
    return `Mật khẩu phòng cần dài từ ${ROOM_PASSWORD_MIN} đến ${ROOM_PASSWORD_MAX} ký tự.`
  }
  return null
}

export function validateRoomName(value: string): string | null {
  const v = value.trim()
  if (!v) return 'Hãy đặt tên cho phòng.'
  if (v.length > 40) return 'Tên phòng dài tối đa 40 ký tự.'
  return null
}
