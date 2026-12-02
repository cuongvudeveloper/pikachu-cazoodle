// Pikachu catalogue entry (GameMeta). Client-authoritative: the browser plays and reports progress.
import type { GameMeta } from '../types'
import { PIKACHU_FIELDS } from './settings'

export const pikachuMeta: GameMeta = {
  id: 'pikachu',
  name: 'Pikachu',
  tagline: 'Nối các cặp quân giống nhau, vượt qua nhiều bàn và ghi điểm cao hơn đối thủ.',
  description:
    'Pikachu cổ điển: tìm và nối các cặp quân giống nhau bằng đường đi tối đa hai lần rẽ. ' +
    'Chơi một mình qua 10 bàn, hoặc thi đấu với nhiều người trong phòng trên cùng các bàn cờ ' +
    'để xem ai ghi được nhiều điểm nhất trước khi hết giờ.',
  accent: '#f5c518',
  icon: '⚡',
  minPlayers: 1,
  maxPlayers: 20,
  defaultDurationMinutes: 10,
  authority: 'client',
  hasSolo: true,
  rankingMetric: 'totalScore',
  rules: [
    'Chọn hai quân giống nhau nối được bằng một đường không bị chắn, rẽ tối đa hai lần; cặp vừa nối sẽ biến mất.',
    'Mỗi bàn có số điểm cố định, được cộng dần theo từng cặp bạn ăn được. Ăn hết bàn là nhận đủ điểm của bàn đó.',
    'Mỗi bàn có một thanh thời gian riêng (số quân × số giây mỗi quân). Hết thời gian của bàn là thua.',
    'Khi qua bàn, bạn được thưởng thêm điểm theo thời gian còn lại của bàn và được cộng thêm lượt đổi vị trí.',
    'Từ bàn thứ hai, sau mỗi cặp ăn được, các quân còn lại bị dồn về một phía; hướng dồn thay đổi theo từng bàn.',
    'Đổi vị trí sẽ xáo lại các quân còn lại, mất một lượt đổi và bị trừ điểm. Khi không còn cặp nào nối được, bàn tự đổi vị trí và cũng mất một lượt.',
    'Hết lượt đổi mà bàn không còn cặp nào nối được là thua.',
    'Số lượt gợi ý có giới hạn và tính cho cả trận, không phải cho từng bàn. Gợi ý không tìm được cặp nào thì không bị tính lượt.',
    'Chơi một mình: hoàn thành 10 bàn là chiến thắng. Trong phòng: các bàn đầu giống nhau cho mọi người, sau bàn 10 là các bàn ngẫu nhiên và trận chỉ kết thúc khi hết giờ phòng.',
    'Xếp hạng theo điểm cao nhất; nếu bằng điểm thì xét số bàn đã qua.',
  ],
  fields: PIKACHU_FIELDS,
}
