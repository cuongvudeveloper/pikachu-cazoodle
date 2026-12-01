// Frozen copy of the original settings parser (commit 1295f1f), used only as a regression oracle.
import type { GameSettings, SettingField, SettingValue } from '../../src/shared/games/types'

export function defaultsFromFields(fields: ReadonlyArray<SettingField>): GameSettings {
  const out: GameSettings = {}
  for (const f of fields) out[f.key] = f.default
  return out
}

function truthy(v: unknown): boolean {
  return v === true || v === 'on' || v === '1' || v === 'true'
}

/**
 * Validates raw values against a field list.
 * - `input` that is not a plain object yields the defaults.
 * - Booleans follow HTML checkbox semantics: a missing key means false.
 * - Numbers are clamped to [min, max] and snapped to `step`; non-numeric input falls back to the default.
 * - Selects must match one of the options, otherwise the default is used.
 * Keys are read as `${keyPrefix}${field.key}` so one form body can carry several games' fields.
 */
function parseSettingValues(
  fields: ReadonlyArray<SettingField>,
  input: unknown,
  keyPrefix: string
): GameSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return defaultsFromFields(fields)
  const raw = input as Record<string, unknown>
  const out: GameSettings = {}
  for (const f of fields) {
    const v: unknown = raw[`${keyPrefix}${f.key}`]
    let value: SettingValue
    if (f.type === 'boolean') {
      value = truthy(v)
    } else if (f.type === 'number') {
      const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v)
      if (!Number.isFinite(n)) {
        value = f.default
      } else {
        const stepped = f.step ? Math.round(n / f.step) * f.step : Math.round(n)
        value = Math.min(f.max, Math.max(f.min, stepped))
      }
    } else {
      value = f.options.some((o) => o.value === v) ? (v as string) : f.default
    }
    out[f.key] = value
  }
  return out
}

/**
 * Builds a game's total settings parser. Form bodies carry `<prefix><key>` names while stored JSON
 * uses bare keys; the prefix is auto-detected from the input. `S` must be the settings type that
 * `fields` describes (the single cast below is the only place that trusts that).
 */
export function makeParseSettings<S extends GameSettings>(
  fields: ReadonlyArray<SettingField>,
  prefix: string
): (input: unknown) => S {
  return (input) => {
    const prefixed =
      !!input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      Object.keys(input).some((k) => k.startsWith(prefix))
    return parseSettingValues(fields, input, prefixed ? prefix : '') as S
  }
}

/**
 * Parses rooms.settings_json with a game's parser. Corrupt JSON is logged (with the room id) and
 * yields the parser's defaults, so a bad row can never crash a page.
 */
export function parseStoredSettings<S extends GameSettings>(
  parse: (input: unknown) => S,
  json: string | null,
  roomId: number
): S {
  let raw: unknown = null
  if (json) {
    try {
      raw = JSON.parse(json)
    } catch (err) {
      console.error(`room ${roomId}: settings_json is not valid JSON, using defaults`, err)
    }
  }
  return parse(raw)
}
