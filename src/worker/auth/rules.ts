// Input rules for accounts and rooms.

const USERNAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}_.'-]{1,22}[\p{L}\p{N}]$/u
// Latin mixed with Cyrillic/Greek is the classic look-alike impersonation trick.
const LATIN_RE = /\p{Script=Latin}/u
const LOOKALIKE_SCRIPTS_RE = /[\p{Script=Cyrillic}\p{Script=Greek}]/u
// C0/C1 controls, line/paragraph separators, zero-width and bidi override characters.
const CONTROL_RE = new RegExp('[\\p{Cc}\\u2028\\u2029\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069]', 'u')
// Same, but allowing tab and line breaks (bio).
// eslint-disable-next-line no-control-regex
const BIO_FORBIDDEN_RE = new RegExp('[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069]', 'u')

export const MIN_PASSWORD_LENGTH = 6
export const MAX_PASSWORD_LENGTH = 128
export const MIN_ROOM_PASSWORD_LENGTH = 6
export const MAX_ROOM_PASSWORD_LENGTH = 64
export const MAX_ROOM_NAME_LENGTH = 40
export const MAX_DISPLAY_NAME_LENGTH = 30
export const MAX_BIO_LENGTH = 200

export function isValidUsername(name: string): boolean {
  if (!USERNAME_RE.test(name)) return false
  return !(LATIN_RE.test(name) && LOOKALIKE_SCRIPTS_RE.test(name))
}

/** Canonical form for case/Unicode-insensitive uniqueness. */
export function usernameKey(name: string): string {
  return name.normalize('NFKC').toLowerCase()
}

/** Plain text without control or bidi-override characters; trimmed. Null when invalid. */
export function cleanText(input: string, min: number, max: number): string | null {
  const text = input.normalize('NFC').trim()
  if (text.length < min || text.length > max || CONTROL_RE.test(text)) return null
  return text
}

/** Bio may contain line breaks. */
export function cleanBio(input: string): string | null {
  const text = input.normalize('NFC').trim()
  if (text.length > MAX_BIO_LENGTH || BIO_FORBIDDEN_RE.test(text)) return null
  return text
}

export const AVATAR_COLOR_RE = /^#[0-9a-fA-F]{6}$/

const AVATAR_PALETTE = ['#c2410c', '#b45309', '#4d7c0f', '#0f766e', '#1d4ed8', '#6d28d9', '#a21caf', '#be123c']

/** Deterministic default avatar colour for a new account. */
export function defaultAvatarColor(username: string): string {
  let h = 0
  for (const ch of username) h = (h * 31 + ch.codePointAt(0)!) >>> 0
  return AVATAR_PALETTE[h % AVATAR_PALETTE.length]!
}
