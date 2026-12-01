import type { z } from 'zod'
import { fail } from './errors'
import type { AppContext } from '../env'

export const MAX_BODY_BYTES = 64 * 1024

/** Reads the raw body with a hard size cap (independent of the Content-Length header). */
async function readCappedText(c: AppContext): Promise<string> {
  const declared = Number(c.req.header('content-length'))
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) fail('payload_too_large')
  const raw = await c.req.text().catch(() => '')
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) fail('payload_too_large')
  return raw
}

/** Parses a JSON object body (required) and validates it with a zod schema. */
export async function parseJson<S extends z.ZodTypeAny>(c: AppContext, schema: S): Promise<z.infer<S>> {
  const raw = await readCappedText(c)
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return fail('invalid_body')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('invalid_body')
  const parsed = schema.safeParse(value)
  if (!parsed.success) return fail('invalid_body')
  return parsed.data as z.infer<S>
}

/** Parses a JSON object body without a schema (game-specific bodies are validated by the game). */
export async function parseJsonValue(c: AppContext): Promise<unknown> {
  const raw = await readCappedText(c)
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('invalid_body')
    return value
  } catch {
    return fail('invalid_body')
  }
}

/** Positive safe integer from a path/query value, or null. */
export function parseId(raw: string | undefined): number | null {
  if (raw === undefined || !/^\d{1,15}$/.test(raw)) return null
  const n = Number(raw)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

export function requireId(raw: string | undefined): number {
  const id = parseId(raw)
  return id === null ? fail('not_found') : id
}
