// Turns a picked photo into the small square data URL POST /api/account/avatar accepts:
// centre-cropped, scaled to AVATAR_PX, WebP (JPEG where the browser cannot encode WebP), at most
// MAX_AVATAR_BYTES. Shrinking happens here so uploads stay tiny and the server only validates.

export const AVATAR_PX = 256
/** Must match the server cap (src/worker/auth/avatarImage.ts). */
export const MAX_AVATAR_BYTES = 40 * 1024
/** Original files larger than this are refused before decoding (phone photos are 2-12 MB). */
export const MAX_SOURCE_BYTES = 20 * 1024 * 1024

export class AvatarImageError extends Error {
  constructor(readonly reason: 'not_image' | 'too_large' | 'unreadable') {
    super(reason)
    this.name = 'AvatarImageError'
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new AvatarImageError('unreadable'))
    r.readAsDataURL(blob)
  })
}

export async function prepareAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new AvatarImageError('not_image')
  if (file.size > MAX_SOURCE_BYTES) throw new AvatarImageError('too_large')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new AvatarImageError('unreadable')
  }
  try {
    // Try progressively smaller outputs until one fits the cap.
    for (const [px, quality] of [[AVATAR_PX, 0.85], [AVATAR_PX, 0.7], [192, 0.7], [160, 0.6]] as const) {
      const canvas = document.createElement('canvas')
      canvas.width = px
      canvas.height = px
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new AvatarImageError('unreadable')
      const side = Math.min(bitmap.width, bitmap.height)
      const sx = (bitmap.width - side) / 2
      const sy = (bitmap.height - side) / 2
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, px, px)
      let blob = await toBlob(canvas, 'image/webp', quality)
      // Browsers without a WebP encoder silently return PNG: use JPEG instead.
      if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality)
      if (blob && blob.size <= MAX_AVATAR_BYTES) return await toDataUrl(blob)
    }
    throw new AvatarImageError('too_large')
  } finally {
    bitmap.close()
  }
}
