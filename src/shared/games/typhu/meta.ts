// Cờ tỷ phú catalogue entry (GameMeta). Server-authoritative: clients send intents. Tokens are the
// Ludo characters and the table backdrops are the Ludo scenes.
import type { GameMeta } from '../types'
import { LUDO_CHARACTERS } from '../ludo/characters'
import { TYPHU_FIELDS } from './settings'

export const typhuMeta: GameMeta = {
  id: 'typhu',
  name: 'Cờ tỷ phú',
  tagline: 'Gieo xúc xắc, mua đất khắp Việt Nam, xây nhà và thu tiền thuê cho đến khi đối thủ phá sản.',
  description:
    'Cờ tỷ phú với bàn cờ 40 ô mang tên các tỉnh thành Việt Nam. Mỗi người bắt đầu với $1500: mua đất, gom đủ bộ màu, ' +
    'xây nhà và khách sạn để thu tiền thuê thật cao, đấu giá, trao đổi đất với nhau, cầm cố khi cần tiền. ' +
    'Người cuối cùng chưa phá sản là tỷ phú; hết giờ thì người giàu nhất (tổng tài sản) thắng.',
  accent: '#1f9d55',
  icon: '🏦',
  minPlayers: 2,
  maxPlayers: 6,
  defaultDurationMinutes: 30,
  unlimitedDuration: true,
  authority: 'server',
  hasSolo: false,
  rankingMetric: 'rating',
  rules: [
    'Mỗi người bắt đầu với $1500 ở ô Xuất phát. Đến lượt, gieo 2 xúc xắc và đi theo tổng số. Đi qua hoặc dừng ở Xuất phát được nhận $200.',
    'Đổ đôi được gieo tiếp; đổ đôi 3 lần liên tiếp thì vào tù ngay.',
    'Dừng ở ô đất, ga tàu hoặc công ty chưa có chủ thì được mua theo giá in trên ô. Không mua thì ô đó được đấu giá cho mọi người (có thể tắt).',
    'Dừng ở ô của người khác thì trả tiền thuê. Gom đủ bộ màu thì tiền thuê đất trống gấp đôi. Ga tàu thu $25, $50, $100, $200 theo số ga chủ đang có. Công ty thu 4 lần số gieo (10 lần nếu có cả hai).',
    'Có đủ bộ màu (không ô nào đang cầm cố) thì được xây nhà, phải xây đều các ô trong bộ; đủ 4 nhà thì lên khách sạn. Ngân hàng chỉ có 32 nhà và 12 khách sạn.',
    'Cần tiền thì bán nhà lại cho ngân hàng nửa giá hoặc cầm cố đất lấy nửa giá; chuộc lại phải trả thêm 10% lãi. Đất cầm cố không thu tiền thuê.',
    'Vào tù: dừng ở ô Vào tù, rút thẻ Vào tù hoặc đổ đôi 3 lần. Ra tù bằng cách nộp phạt $50, dùng thẻ Ra tù miễn phí hoặc gieo được đôi (tối đa 3 lần, lần thứ 3 không được đôi thì nộp $50 rồi đi). Ở tù vẫn thu tiền thuê bình thường.',
    'Ô Cơ hội và Khí vận: rút một thẻ và làm theo. Ô thuế: nộp tiền cho ngân hàng.',
    'Đến lượt mình, bạn có thể đề nghị trao đổi đất, tiền và thẻ ra tù với người chơi khác; người kia đồng ý hoặc từ chối.',
    'Không đủ tiền trả nợ thì phải bán nhà, cầm cố để trả; vẫn không đủ thì phá sản và mọi tài sản thuộc về chủ nợ. Người cuối cùng còn lại thắng. Hết giờ thì xếp hạng theo tổng tài sản (tiền + giá đất, đất cầm cố tính nửa giá + giá nhà đã xây).',
    'Mỗi lượt có giới hạn thời gian. Hết giờ máy làm thay một bước an toàn; hết giờ 3 lần liên tiếp thì bị tính phá sản.',
  ],
  fields: TYPHU_FIELDS,
  memberChoice: {
    label: 'Chọn nhân vật',
    help: 'Nhân vật này sẽ là quân cờ của bạn trên bàn cờ.',
    unique: true,
    options: LUDO_CHARACTERS,
  },
}
