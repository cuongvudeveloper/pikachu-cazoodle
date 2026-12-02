/** Largest stored picture, decoded (the client sends a 256 px WebP, usually 5-25 KB). Matches the D1 CHECK. */
export const MAX_AVATAR_BYTES = 40 * 1024

export type AvatarMime = 'image/webp' | 'image/jpeg' | 'image/png'

const DATA_URL_RE = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/

/** True when the bytes start with the signature of `mime` (the declared type must match the content). */
function hasSignature(mime: AvatarMime, b: Uint8Array): boolean {
  const at = (offset: number, sig: number[]) => sig.every((v, i) => b[offset + i] === v)
  switch (mime) {
    case 'image/png':
      return at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    case 'image/jpeg':
      return at(0, [0xff, 0xd8, 0xff])
    case 'image/webp':
      return at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50]) // RIFF....WEBP
  }
}

/** Decodes and validates an uploaded picture; null when it is not an accepted image or too large. */
export function decodeAvatar(dataUrl: string): { mime: AvatarMime; bytes: Uint8Array } | null {
  const m = DATA_URL_RE.exec(dataUrl)
  if (!m) return null
  const mime = m[1] as AvatarMime
  let bin: string
  try {
    bin = atob(m[2]!)
  } catch {
    return null
  }
  if (bin.length < 12 || bin.length > MAX_AVATAR_BYTES) return null
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return hasSignature(mime, bytes) ? { mime, bytes } : null
}
