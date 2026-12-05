// Cờ tỷ phú per-room settings. `auctions` is the official rule (on by default, can be switched off
// as a house rule), `freeParking` is the common house rule chosen by the owner (off by default),
// `turnSeconds` is only a time limit and `scene` reuses the Ludo table backdrops.
import { LUDO_FIELDS } from '../ludo/settings'
import { makeParseSettings } from '../settings'
import type { SettingField } from '../types'
import type { TyphuSettings } from './types'

export type { TyphuSettings }

const LUDO_SCENE = LUDO_FIELDS.find((f) => f.key === 'scene')

export const TYPHU_FIELDS: ReadonlyArray<SettingField> = [
  {
    key: 'auctions',
    type: 'boolean',
    label: 'Đấu giá đất',
    help: 'Luật chính thức: người dừng ở ô đất chưa có chủ mà không mua thì ô đó được đem ra đấu giá cho mọi người.',
    default: true,
  },
  {
    key: 'freeParking',
    type: 'boolean',
    label: 'Hũ tiền Bãi đỗ xe',
    help: 'Luật nhà (không chính thức): tiền thuế và tiền phạt dồn vào hũ; ai dừng ở Bãi đỗ xe thì nhận cả hũ.',
    default: false,
  },
  {
    key: 'turnSeconds',
    type: 'number',
    label: 'Giới hạn thời gian mỗi lượt (giây)',
    help: 'Không phải luật chơi. Hết giờ máy làm thay một bước an toàn; hết giờ 3 lần liên tiếp thì bị tính phá sản.',
    min: 20,
    max: 180,
    step: 5,
    default: 60,
  },
  ...(LUDO_SCENE && LUDO_SCENE.type === 'select'
    ? [{ ...LUDO_SCENE, help: 'Không phải luật chơi. Khung cảnh quanh bàn cờ ở chế độ 3D.' }]
    : []),
]

/** Total parser for stored/posted JSON (bare keys); never throws. */
export const parseTyphuSettings = makeParseSettings<TyphuSettings>(TYPHU_FIELDS)
