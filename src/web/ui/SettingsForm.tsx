import type { ComponentType } from 'react'
import type { GameSettings, SettingField, SettingValue } from '../../shared/games/types'
import { NumberField, Select, Toggle } from './fields'

export type SettingsErrors = Record<string, string>

/** Validates concrete values against the declared fields. Returns a map key -> Vietnamese message. */
export function validateSettings(fields: ReadonlyArray<SettingField>, values: Record<string, SettingValue>): SettingsErrors {
  const errors: SettingsErrors = {}
  for (const f of fields) {
    const v = values[f.key]
    if (f.type === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        errors[f.key] = 'Hãy nhập một con số.'
      } else if (v < f.min || v > f.max) {
        errors[f.key] = `Hãy nhập giá trị từ ${f.min} đến ${f.max}.`
      } else if (f.step && Math.abs((v - f.min) / f.step - Math.round((v - f.min) / f.step)) > 1e-9) {
        errors[f.key] = `Giá trị phải tăng theo bước ${f.step}, tính từ ${f.min}.`
      }
    } else if (f.type === 'select') {
      if (!f.options.some((o) => o.value === v)) errors[f.key] = 'Hãy chọn một mục trong danh sách.'
    }
  }
  return errors
}

export function hasErrors(e: SettingsErrors): boolean {
  return Object.keys(e).length > 0
}

export interface SettingsFormProps {
  fields: ReadonlyArray<SettingField>
  values: GameSettings
  onChange: (values: GameSettings) => void
  disabled?: boolean
  /** Show the validation messages (defaults to true; validation always runs). */
  showErrors?: boolean
  /** Optional previews of select values, keyed by field key (e.g. a game's backdrop). */
  previews?: Readonly<Record<string, ComponentType<{ value: string; label: string }>>>
}

/** Renders any game's `fields` generically: number, boolean and select inputs with range hints. */
export function SettingsForm({ fields, values, onChange, disabled, showErrors = true, previews }: SettingsFormProps) {
  const errors = validateSettings(fields, values)
  const set = (key: string, v: SettingValue) => onChange({ ...values, [key]: v })
  if (fields.length === 0) return <p className="text-sm text-paper-400">Trò chơi này không có gì để tùy chỉnh.</p>
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const err = showErrors ? (errors[f.key] ?? null) : null
        if (f.type === 'boolean') {
          return (
            <div key={f.key} className="sm:col-span-2">
              <Toggle
                label={f.label}
                hint={f.help}
                checked={values[f.key] === true}
                disabled={disabled}
                onChange={(c) => set(f.key, c)}
              />
            </div>
          )
        }
        if (f.type === 'select') {
          const value = String(values[f.key] ?? f.default)
          const Preview = previews?.[f.key]
          const select = (
            <Select
              key={f.key}
              label={f.label}
              hint={f.help}
              error={err}
              disabled={disabled}
              options={f.options}
              value={value}
              onChange={(e) => set(f.key, e.target.value)}
            />
          )
          if (!Preview) return select
          return (
            <div key={f.key} className="space-y-2 sm:col-span-2">
              {select}
              <Preview value={value} label={f.options.find((o) => o.value === value)?.label ?? value} />
            </div>
          )
        }
        return (
          <NumberField
            key={f.key}
            label={f.label}
            hint={f.help ? `${f.help} (${f.min}–${f.max})` : `Từ ${f.min} đến ${f.max}`}
            error={err}
            disabled={disabled}
            min={f.min}
            max={f.max}
            step={f.step}
            value={typeof values[f.key] === 'number' ? (values[f.key] as number) : f.default}
            onChange={(n) => set(f.key, n)}
          />
        )
      })}
    </div>
  )
}
