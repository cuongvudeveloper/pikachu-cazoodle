// Pikachu per-room rules: the declarative form fields, their typed shape and the parser.
import { defaultsFromFields, makeParseSettings } from '../settings'
import type { SettingField } from '../types'

/** Per-room Pikachu rules. Defaults reproduce the original solo behaviour exactly. */
export type PikachuSettings = {
  secPerPiece: number
  pointsPerLevel: number
  timeBonusMax: number
  shufflePenalty: number
  hintLimit: number
  hintPenalty: number
  shuffleLimit: number
  shuffleBonusPerLevel: number
}

// Every numeric default must be reachable: min + k * step (the parser snaps values to the step).
export const PIKACHU_FIELDS: ReadonlyArray<SettingField> = [
  {
    key: 'secPerPiece', type: 'number', min: 1, max: 10, step: 1, default: 4,
    label: 'Giây mỗi quân',
    help: 'Thanh thời gian của mỗi bàn = số quân × số giây này.',
  },
  {
    key: 'pointsPerLevel', type: 'number', min: 100, max: 2000, step: 10, default: 720,
    label: 'Điểm mỗi bàn',
    help: 'Điểm nhận được khi ăn hết một bàn.',
  },
  {
    key: 'timeBonusMax', type: 'number', min: 0, max: 2000, step: 2, default: 576,
    label: 'Thưởng thời gian tối đa',
    help: 'Số điểm thưởng tối đa, tính theo thời gian còn lại khi qua bàn.',
  },
  {
    key: 'shufflePenalty', type: 'number', min: 0, max: 500, step: 10, default: 50,
    label: 'Điểm trừ mỗi lần đổi vị trí',
    help: 'Số điểm bị trừ cho mỗi lần đổi vị trí các quân.',
  },
  {
    key: 'hintLimit', type: 'number', min: 0, max: 20, step: 1, default: 3,
    label: 'Số lượt gợi ý',
    help: 'Số lượt gợi ý dùng cho cả trận.',
  },
  {
    key: 'hintPenalty', type: 'number', min: 0, max: 500, step: 10, default: 0,
    label: 'Điểm trừ mỗi lần gợi ý',
    help: 'Số điểm bị trừ cho mỗi lần dùng gợi ý (0 = không trừ).',
  },
  {
    key: 'shuffleLimit', type: 'number', min: 0, max: 30, step: 1, default: 10,
    label: 'Số lượt đổi vị trí ban đầu',
    help: 'Số lượt đổi vị trí có sẵn khi bắt đầu trận.',
  },
  {
    key: 'shuffleBonusPerLevel', type: 'number', min: 0, max: 5, step: 1, default: 1,
    label: 'Lượt đổi vị trí thưởng mỗi bàn',
    help: 'Số lượt đổi vị trí được cộng thêm mỗi khi qua một bàn.',
  },
]

/** Total parser for stored/posted JSON (bare keys); never throws. */
export const parsePikachuSettings = makeParseSettings<PikachuSettings>(PIKACHU_FIELDS)

export const DEFAULT_PIKACHU_SETTINGS: PikachuSettings = Object.freeze(
  defaultsFromFields(PIKACHU_FIELDS) as PikachuSettings
)
