// Ludo ("Cờ cá ngựa") catalogue entry (GameMeta). Server-authoritative: clients send intents.
import type { GameMeta } from '../types'
import { LUDO_CHARACTERS } from './characters'
import { LUDO_FIELDS } from './settings'

export const ludoMeta: GameMeta = {
  id: 'ludo',
  name: 'Cờ cá ngựa',
  tagline: 'Gieo xúc xắc, đưa cả 4 ngựa lên chuồng đích trước đối thủ.',
  description:
    'Cờ cá ngựa truyền thống: mỗi người có 4 ngựa, gieo xúc xắc để đưa ngựa chạy hết một vòng bàn cờ 56 ô rồi leo lên chuồng đích. ' +
    'Đá ngựa đối thủ về chuồng và trở thành người đầu tiên đưa cả 4 ngựa lên các bậc 3 đến 6 để giành chiến thắng.',
  accent: '#e4572e',
  icon: '🐎',
  minPlayers: 2,
  maxPlayers: 4,
  defaultDurationMinutes: 30,
  unlimitedDuration: true,
  authority: 'server',
  hasSolo: false,
  rankingMetric: 'rating',
  rules: [
    'Mỗi người có 4 ngựa trong chuồng ở góc bàn. Hai người chơi ngồi đối diện nhau.',
    'Đến lượt mình, bạn gieo xúc xắc rồi chọn một ngựa để đi đúng số đã gieo. Không đi được thì mất lượt.',
    'Mặc định phải gieo được 6 mới đưa được ngựa ra cửa chuồng. Gieo được 6 (hoặc đổ đôi khi chơi hai xúc xắc) thì được gieo thêm, tối đa 3 lần liền.',
    'Ngựa chạy hết một vòng 56 ô tới cửa chuồng đích của mình rồi leo các bậc 1 đến 6. Mặc định ngựa không được vượt qua ngựa khác đứng chắn đường.',
    'Dừng đúng ô có ngựa đối thủ thì đá ngựa đó về chuồng.',
    'Thắng khi cả 4 ngựa đứng ở các bậc 3, 4, 5, 6. Nếu trận hết giờ thì xếp hạng theo điểm chuồng (tổng số bậc), rồi đến điểm đường.',
    'Các luật tùy chọn (xuất chuồng, nhảy qua ngựa, lên chuồng, số xúc xắc, đi lùi, đá ngựa ở cửa) do chủ phòng chọn.',
    'Mỗi lượt có giới hạn thời gian. Hết giờ máy đi thay; hết giờ ba lần liên tiếp thì bị loại khỏi trận.',
  ],
  fields: LUDO_FIELDS,
  memberChoice: {
    label: 'Chọn nhân vật',
    help: 'Nhân vật này sẽ làm ngựa của bạn trên bàn cờ.',
    unique: true,
    options: LUDO_CHARACTERS,
  },
}
