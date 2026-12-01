// Password hashing (PBKDF2-SHA256 via WebCrypto), constant-time compare and token helpers.
const PBKDF2_ITERATIONS = 100_000 // Workers WebCrypto maximum
const HASH_PREFIX = 'pbkdf2$'
const encoder = new TextEncoder()

export function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) return null
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256
  )
  return toHex(bits)
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const ab = encoder.encode(a)
  const bb = encoder.encode(b)
  let diff = ab.length ^ bb.length
  const len = Math.max(ab.length, bb.length)
  for (let i = 0; i < len; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0)
  return diff === 0
}

/** Returns 'pbkdf2$<iterations>$<salt hex>$<hash hex>'. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derive(password, salt, PBKDF2_ITERATIONS)
  return `${HASH_PREFIX}${PBKDF2_ITERATIONS}$${toHex(salt)}$${hash}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!stored.startsWith(HASH_PREFIX)) return false
  const [, iterStr, saltHex, hashHex] = stored.split('$')
  const iterations = Number(iterStr)
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS) return false
  const salt = saltHex ? fromHex(saltHex) : null
  if (!salt || !hashHex) return false
  return safeEqual(await derive(password, salt, iterations), hashHex)
}

// Created lazily: WebCrypto is not allowed in the Workers global scope.
let dummyHash: Promise<string> | undefined

/** Burns comparable CPU for an unknown username so timing does not reveal which names exist. */
export async function verifyDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword('dummy-password-for-timing')
  await verifyPassword(password, await dummyHash)
}

export async function sha256Hex(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
}

/** base64url (no padding) HMAC-SHA256 of `data` keyed by `secret`. */
export async function hmacBase64Url(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(data)))
  let bin = ''
  for (const b of sig) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 32 random bytes as hex: the session token handed to the browser. */
export function newToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)))
}

/** Cryptographically strong RNG in [0, 1) for game setup (boards, dice). */
export function secureRng(): () => number {
  return () => crypto.getRandomValues(new Uint32Array(1))[0]! / 4294967296
}
