import { isGiphyUrl } from '../../shared/giphy'
import { fail } from './errors'

export const CHAT_MAX_LEN = 300

/** Trims and validates a chat/DM text (plain text or an allow-listed `gif:` URL). Throws `invalid_body`. */
export function cleanChatText(raw: string): string {
  const text = raw.trim()
  if (text.startsWith('gif:') && !isGiphyUrl(text.slice(4))) fail('invalid_body')
  // eslint-disable-next-line no-control-regex
  if (text.length === 0 || text.length > CHAT_MAX_LEN || /[\u0000-\u001f\u007f]/.test(text)) fail('invalid_body')
  return text
}
