// "Đường lên đỉnh Olympia" catalogue entry (GameMeta). Server-authoritative: clients send intents,
// the server draws questions from the olympia_questions bank and grades typed answers.
import type { GameMeta } from '../types'
import { LUDO_CHARACTERS } from '../ludo/characters'
import { OLYMPIA_FIELDS } from './settings'

export const olympiaMeta: GameMeta = {
  id: 'olympia',
  name: 'Đường lên đỉnh Olympia',
  tagline: 'Khởi động, vượt chướng ngại vật và về đích với hơn 21.000 câu hỏi thật của chương trình.',
  description:
    'Thi kiến thức theo thể thức Đường lên đỉnh Olympia với bộ câu hỏi lấy từ các mùa thi đã phát sóng. ' +
    'Tối đa 4 thí sinh đứng trên sân khấu 3D bằng nhân vật của mình, gõ đáp án, bấm chuông giành quyền trả lời ' +
    'và chọn gói câu hỏi Về đích cùng Ngôi sao hy vọng để leo lên đỉnh.',
  accent: '#1d6fd8',
  icon: '🏔️',
  minPlayers: 1,
  maxPlayers: 4,
  defaultDurationMinutes: 30,
  unlimitedDuration: true,
  authority: 'server',
  hasSolo: false,
  rankingMetric: 'rating',
  rules: [
    'Trận đấu gồm ba vòng: Khởi động, Vượt chướng ngại vật và Về đích. Bạn gõ đáp án vào ô trả lời, máy tự chấm (không phân biệt dấu, hoa thường).',
    'Khởi động, phần thi riêng: lần lượt từng thí sinh trả lời 6 câu hỏi. Mỗi câu đúng được 10 điểm, sai không bị trừ.',
    'Khởi động, phần thi chung: 12 câu hỏi, ai bấm chuông trước được trả lời. Đúng được 10 điểm, sai hoặc không trả lời bị trừ 5 điểm.',
    'Vượt chướng ngại vật: các thí sinh lần lượt chọn hàng ngang; mọi thí sinh cùng trả lời, mỗi đáp án đúng được 10 điểm. Ô trung tâm (nếu có) được hỏi sau cùng. Bộ câu hỏi không có từ khóa chướng ngại vật nên không có phần đoán từ khóa.',
    'Về đích: mỗi thí sinh chọn gói 3 câu, mỗi câu 20 hoặc 30 điểm, và có thể đặt Ngôi sao hy vọng vào một câu: đúng được gấp đôi, sai bị trừ đúng số điểm câu đó.',
    'Về đích: trả lời sai hoặc hết giờ thì các thí sinh khác được bấm chuông giành quyền. Đúng được số điểm câu hỏi, lấy từ thí sinh đang thi (thí sinh đã bị trừ vì Ngôi sao thì không bị trừ thêm); sai bị trừ một nửa số điểm câu hỏi.',
    'Câu 30 điểm ở Về đích có thêm 5 giây suy nghĩ. Thời gian gõ đáp án và thời gian bấm chuông do chủ phòng chọn.',
    'Kết thúc trận, thí sinh nhiều điểm nhất lên đỉnh Olympia. Bằng điểm thì đồng hạng. Nếu phòng hết giờ trước, xếp hạng theo điểm hiện có.',
  ],
  fields: OLYMPIA_FIELDS,
  memberChoice: {
    label: 'Chọn nhân vật',
    help: 'Nhân vật này sẽ đứng ở bục thí sinh của bạn trên sân khấu.',
    unique: true,
    options: LUDO_CHARACTERS,
  },
}
