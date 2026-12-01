// Declarative settings parsing shared by the Worker (validates stored/posted JSON) and the SPA
// (renders the form from the same fields). Pure module: no DOM, no Workers globals.
import type { GameSettings, SettingField, SettingValue } from './types'

export function defaultsFromFields(fields: ReadonlyArray<SettingField>): GameSettings {
  const out: GameSettings = {}
  for (const f of fields) out[f.key] = f.default
  return out
}

function truthy(v: unknown): boolean {
  return v === true || v === 'on' || v === '1' || v === 'true'
}

function toNumber(v: unknown): number {
  if (typeof v === 'string' && v.trim() === '') return NaN
  try {
    return Number(v)
  } catch {
    return NaN // e.g. a Symbol: Number() throws, the parser must not
  }
}

/**
 * Builds a game's total settings parser (never throws). Input is JSON with bare keys:
 *  - a value that is not a plain object yields the defaults;
 *  - numbers are snapped to `step` (or rounded) and clamped to [min, max]; non-numeric input and
 *    blank strings fall back to the default;
 *  - selects must match one of the options, otherwise the default is used;
 *  - booleans accept true / 'on' / '1' / 'true'; any other present value is false; a MISSING key
 *    keeps the default (JSON semantics, not HTML checkbox semantics);
 *  - unknown keys are dropped.
 * `S` must be the settings type that `fields` describes (the single cast below trusts that).
 */
export function makeParseSettings<S extends GameSettings>(
  fields: ReadonlyArray<SettingField>
): (input: unknown) => S {
  return (input) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return defaultsFromFields(fields) as S
    }
    const raw = input as Record<string, unknown>
    const out: GameSettings = {}
    for (const f of fields) {
      const v: unknown = Object.prototype.hasOwnProperty.call(raw, f.key) ? raw[f.key] : undefined
      let value: SettingValue
      if (f.type === 'boolean') {
        value = v === undefined ? f.default : truthy(v)
      } else if (f.type === 'number') {
        const n = toNumber(v)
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
    return out as S
  }
}

/** True when every field of `settings` equals its default (a missing key counts as the default). */
export function isDefaultSettings(fields: ReadonlyArray<SettingField>, settings: GameSettings): boolean {
  return fields.every((f) => (settings[f.key] ?? f.default) === f.default)
}
