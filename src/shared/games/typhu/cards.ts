// Cơ hội and Khí vận cards: 16 each. The card kinds and amounts follow the genre's standard decks;
// the Vietnamese wording and destinations are this project's own board.
import type { DeckId } from './types'

export type CardEffect =
  /** Receive (positive) or pay the bank (negative). */
  | { t: 'money'; amount: number }
  /** Advance to a square, collecting the salary when passing Xuất phát. */
  | { t: 'goto'; square: number }
  /** Advance to the nearest station (double rent) or utility (10x a new roll) ahead. */
  | { t: 'nearest'; kind: 'station' | 'utility' }
  | { t: 'back'; steps: number }
  | { t: 'jail' }
  | { t: 'jailFree' }
  /** Pay the bank per house and per hotel owned. */
  | { t: 'repairs'; house: number; hotel: number }
  /** Collect from (positive) or pay to (negative) every other player. */
  | { t: 'each'; amount: number }

export interface Card {
  text: string
  effect: CardEffect
}

export const CARDS: Record<DeckId, ReadonlyArray<Card>> = {
  chance: [
    { text: 'Tiến thẳng về ô Xuất phát. Nhận $200.', effect: { t: 'goto', square: 0 } },
    { text: 'Đi đến TP. Hồ Chí Minh.', effect: { t: 'goto', square: 39 } },
    { text: 'Đi đến Hội An. Đi qua ô Xuất phát thì nhận $200.', effect: { t: 'goto', square: 19 } },
    { text: 'Đi đến Ninh Bình. Đi qua ô Xuất phát thì nhận $200.', effect: { t: 'goto', square: 11 } },
    { text: 'Đi đến ga tàu gần nhất phía trước. Có chủ thì trả gấp đôi tiền thuê; chưa có chủ thì được mua.', effect: { t: 'nearest', kind: 'station' } },
    { text: 'Đi đến ga tàu gần nhất phía trước. Có chủ thì trả gấp đôi tiền thuê; chưa có chủ thì được mua.', effect: { t: 'nearest', kind: 'station' } },
    { text: 'Đi đến công ty gần nhất phía trước. Có chủ thì gieo xúc xắc và trả gấp 10 lần số gieo; chưa có chủ thì được mua.', effect: { t: 'nearest', kind: 'utility' } },
    { text: 'Ngân hàng chia cổ tức. Nhận $50.', effect: { t: 'money', amount: 50 } },
    { text: 'Thẻ ra tù miễn phí. Giữ thẻ này đến khi dùng hoặc trao đổi.', effect: { t: 'jailFree' } },
    { text: 'Lùi lại 3 ô.', effect: { t: 'back', steps: 3 } },
    { text: 'Vào tù ngay. Không đi qua ô Xuất phát, không nhận $200.', effect: { t: 'jail' } },
    { text: 'Tu sửa nhà cửa: trả $25 mỗi căn nhà và $100 mỗi khách sạn.', effect: { t: 'repairs', house: 25, hotel: 100 } },
    { text: 'Phạt chạy quá tốc độ. Trả $15.', effect: { t: 'money', amount: -15 } },
    { text: 'Đi tàu từ Ga Hà Nội. Đi qua ô Xuất phát thì nhận $200.', effect: { t: 'goto', square: 5 } },
    { text: 'Bạn được bầu làm trưởng thôn. Trả mỗi người chơi $50.', effect: { t: 'each', amount: -50 } },
    { text: 'Khoản vay xây nhà đáo hạn. Nhận $150.', effect: { t: 'money', amount: 150 } },
  ],
  chest: [
    { text: 'Tiến thẳng về ô Xuất phát. Nhận $200.', effect: { t: 'goto', square: 0 } },
    { text: 'Ngân hàng tính nhầm có lợi cho bạn. Nhận $200.', effect: { t: 'money', amount: 200 } },
    { text: 'Tiền khám bệnh. Trả $50.', effect: { t: 'money', amount: -50 } },
    { text: 'Bán cổ phiếu có lãi. Nhận $50.', effect: { t: 'money', amount: 50 } },
    { text: 'Thẻ ra tù miễn phí. Giữ thẻ này đến khi dùng hoặc trao đổi.', effect: { t: 'jailFree' } },
    { text: 'Vào tù ngay. Không đi qua ô Xuất phát, không nhận $200.', effect: { t: 'jail' } },
    { text: 'Sổ tiết kiệm đáo hạn. Nhận $100.', effect: { t: 'money', amount: 100 } },
    { text: 'Được hoàn thuế thu nhập. Nhận $20.', effect: { t: 'money', amount: 20 } },
    { text: 'Hôm nay sinh nhật bạn. Mỗi người chơi mừng bạn $10.', effect: { t: 'each', amount: 10 } },
    { text: 'Bảo hiểm nhân thọ đáo hạn. Nhận $100.', effect: { t: 'money', amount: 100 } },
    { text: 'Viện phí. Trả $100.', effect: { t: 'money', amount: -100 } },
    { text: 'Đóng học phí. Trả $50.', effect: { t: 'money', amount: -50 } },
    { text: 'Nhận phí tư vấn $25.', effect: { t: 'money', amount: 25 } },
    { text: 'Đóng góp sửa đường: trả $40 mỗi căn nhà và $115 mỗi khách sạn.', effect: { t: 'repairs', house: 40, hotel: 115 } },
    { text: 'Đạt giải nhì cuộc thi hát karaoke. Nhận $10.', effect: { t: 'money', amount: 10 } },
    { text: 'Được thừa kế. Nhận $100.', effect: { t: 'money', amount: 100 } },
  ],
}

/** Index of the "ra tù miễn phí" card in each deck. */
export const JAIL_FREE_CARD: Record<DeckId, number> = {
  chance: CARDS.chance.findIndex((c) => c.effect.t === 'jailFree'),
  chest: CARDS.chest.findIndex((c) => c.effect.t === 'jailFree'),
}

export const DECK_NAMES: Record<DeckId, string> = { chance: 'Cơ hội', chest: 'Khí vận' }
