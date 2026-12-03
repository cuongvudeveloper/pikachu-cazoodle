// "Đường lên đỉnh Olympia" per-room settings. None of them changes a rule of the show:
// `answerSeconds` and `buzzSeconds` only make room for typing instead of speaking, and `scene`
// picks the stage backdrop (the same themes as the Ludo table, see ../ludo/settings.ts).
import { LUDO_FIELDS } from '../ludo/settings'
import { makeParseSettings } from '../settings'
import type { SettingField } from '../types'
import type { OlympiaSettings } from './types'

export type { OlympiaSettings }

const LUDO_SCENE = LUDO_FIELDS.find((f) => f.key === 'scene')

export const OLYMPIA_FIELDS: ReadonlyArray<SettingField> = [
  {
    key: 'answerSeconds',
    type: 'number',
    label: 'Thời gian trả lời (giây)',
    help: 'Không phải luật chơi. Thời gian gõ đáp án cho mỗi câu; câu 30 điểm ở Về đích được thêm 5 giây như chương trình thật.',
    min: 10,
    max: 60,
    step: 5,
    default: 20,
  },
  {
    key: 'buzzSeconds',
    type: 'number',
    label: 'Thời gian bấm chuông (giây)',
    help: 'Không phải luật chơi. Thời gian mở chuông ở phần thi chung Khởi động và khi giành quyền trả lời ở Về đích.',
    min: 3,
    max: 20,
    step: 1,
    default: 8,
  },
  ...(LUDO_SCENE && LUDO_SCENE.type === 'select'
    ? [{ ...LUDO_SCENE, help: 'Không phải luật chơi. Khung cảnh phía sau sân khấu 3D.' }]
    : []),
]

/** Total parser for stored/posted JSON (bare keys); never throws. */
export const parseOlympiaSettings = makeParseSettings<OlympiaSettings>(OLYMPIA_FIELDS)
