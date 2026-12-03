// Cờ cá ngựa per-room settings: the declarative form fields and the total parser. Most options are
// house rules of the real game (labels and hints follow the reference project's rule dialog).
// Exceptions: `turnSeconds` is only a time limit, `scene` only picks the table backdrop, and
// `allowPass` and `startWithHorse` were added at the owner's explicit request (they are not taken
// from the reference project).
import { makeParseSettings } from '../settings'
import type { SettingField } from '../types'
import type { LudoSettings } from './types'

export type { LudoSettings }

export const LUDO_FIELDS: ReadonlyArray<SettingField> = [
  {
    key: 'exit',
    type: 'select',
    label: 'Xuất chuồng',
    help: 'Số phải gieo được để đưa một ngựa ra cửa chuồng.',
    options: [
      { value: '6', label: 'Gieo được 6' },
      { value: '1-6', label: 'Gieo được 1 hoặc 6' },
    ],
    default: '6',
  },
  {
    key: 'jump',
    type: 'boolean',
    label: 'Nhảy qua ngựa khác',
    help: 'Mặc định ngựa không được vượt qua bất kỳ ngựa nào đứng chắn đường (kể cả trong chuồng đích).',
    default: false,
  },
  {
    key: 'home',
    type: 'select',
    label: 'Lên chuồng',
    help: 'Đúng số: từ cửa gieo n lên bậc n, sau đó muốn lên bậc k phải gieo đúng k.',
    options: [
      { value: 'exact', label: 'Đúng số từng bậc' },
      { value: 'free', label: 'Đi theo số gieo' },
    ],
    default: 'exact',
  },
  {
    key: 'dice',
    type: 'select',
    label: 'Xúc xắc',
    help: 'Hai viên: mỗi viên là một nước đi riêng; đổ đôi được gieo thêm; đôi 6 ra được hai ngựa.',
    options: [
      { value: '1', label: '1 viên' },
      { value: '2', label: '2 viên' },
    ],
    default: '1',
  },
  {
    key: 'reverse',
    type: 'select',
    label: 'Đi lùi',
    help: 'Ngựa trên đường có thể lùi lại theo số gieo, để đá ngựa đang đuổi phía sau.',
    options: [
      { value: 'off', label: 'Không' },
      { value: 'capture', label: 'Chỉ khi đá được' },
      { value: 'any', label: 'Tùy ý' },
    ],
    default: 'off',
  },
  {
    key: 'captureOnStart',
    type: 'boolean',
    label: 'Xuất chuồng đá ngựa ở cửa',
    help: 'Ngựa đối thủ đứng ở cửa xuất chuồng của bạn sẽ bị đá khi bạn xuất chuồng.',
    default: true,
  },
  {
    key: 'allowPass',
    type: 'boolean',
    label: 'Cho phép không đi',
    help: 'Sau khi gieo, người chơi được bỏ lượt dù còn nước đi. Máy không tự đi giúp.',
    default: false,
  },
  {
    key: 'startWithHorse',
    type: 'boolean',
    label: 'Có sẵn 1 ngựa ở cửa',
    help: 'Đầu trận, mỗi người đã có 1 ngựa đứng ở cửa xuất chuồng, 3 ngựa còn lại trong chuồng.',
    default: false,
  },
  {
    key: 'turnSeconds',
    type: 'number',
    label: 'Giới hạn thời gian mỗi lượt (giây)',
    help: 'Không phải luật chơi. Hết giờ máy sẽ đi thay; hết giờ 3 lần liên tiếp thì bị loại khỏi trận.',
    min: 15,
    max: 120,
    step: 5,
    default: 45,
  },
  {
    key: 'scene',
    type: 'select',
    label: 'Phông nền',
    help: 'Không phải luật chơi. Khung cảnh quanh bàn cờ ở chế độ 3D.',
    options: [
      { value: 'room', label: 'Phòng gỗ' },
      { value: 'sea', label: 'Biển' },
      { value: 'cosmos', label: 'Concert BIGBANG · Cosmos' },
      { value: 'ubermensch', label: 'Concert G-Dragon · Übermensch' },
      { value: 'blackpink', label: 'Concert BLACKPINK · Born Pink' },
      { value: 'space', label: 'Vũ trụ' },
      { value: 'snow', label: 'Rừng tuyết' },
      { value: 'sakura', label: 'Vườn hoa anh đào' },
      { value: 'desert', label: 'Sa mạc hoàng hôn' },
      { value: 'prison', label: 'Trong tù' },
      { value: 'hospital', label: 'Bệnh viện' },
      { value: 'haunted', label: 'Nhà hoang' },
      { value: 'tet', label: 'Lễ · Tết Nguyên Đán' },
      { value: 'noel', label: 'Lễ · Giáng sinh' },
      { value: 'trungthu', label: 'Lễ · Trung thu' },
      { value: 'quockhanh', label: 'Lễ · Quốc khánh 2/9' },
      { value: 'hungvuong', label: 'Lễ · Giỗ Tổ Hùng Vương' },
      { value: 'phunu', label: 'Lễ · Ngày Phụ nữ (8/3 · 20/10)' },
      { value: 'nhagiao', label: 'Lễ · Ngày Nhà giáo 20/11' },
    ],
    default: 'room',
  },
]

/** Total parser for stored/posted JSON (bare keys); never throws. */
export const parseLudoSettings = makeParseSettings<LudoSettings>(LUDO_FIELDS)
