// Giphy URL allow-list, shared by the Worker (validation) and the SPA (rendering).

const HOST_RE = /^(media\d*|i)\.giphy\.com$/

/** True for https URLs on media.giphy.com, mediaN.giphy.com or i.giphy.com (no credentials, default port). */
export function isGiphyUrl(value: string): boolean {
  if (value.length > 250) return false
  let u: URL
  try {
    u = new URL(value)
  } catch {
    return false
  }
  return u.protocol === 'https:' && HOST_RE.test(u.hostname) && u.port === '' && u.username === '' && u.password === ''
}

/** The URL of a `gif:<url>` chat message, or null when the text is not a valid GIF message. */
export function parseGifMessage(text: string): string | null {
  if (!text.startsWith('gif:')) return null
  const url = text.slice(4)
  return isGiphyUrl(url) ? url : null
}
