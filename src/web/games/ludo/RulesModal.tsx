import type { SettingField } from '../../../shared/games/types'
import { LUDO_FIELDS } from '../../../shared/games/ludo/settings'
import type { LudoSettings } from '../../../shared/games/ludo/types'
import { Modal } from '../../ui'

/** Vietnamese text of one setting value. */
export function formatSetting(field: SettingField, settings: LudoSettings): string {
  const value = (settings as Record<string, unknown>)[field.key]
  if (field.type === 'boolean') return value ? 'Có' : 'Không'
  if (field.type === 'select') return field.options.find((o) => o.value === value)?.label ?? String(value ?? '')
  return String(value ?? field.default)
}

/** How to operate the match screen (keep in sync with Match.tsx, Board.tsx and Board3D.tsx). */
const CONTROLS: ReadonlyArray<[string, string]> = [
  ['Gieo xúc xắc', 'Khi tới lượt, nút Gieo sáng lên: bấm nút hoặc nhấn phím Space / Enter.'],
  ['Đi ngựa', 'Ngựa đi được sẽ sáng lên. Bấm vào ngựa, hoặc bấm ô đích được đánh dấu (ô đỏ là nước đá ngựa đối thủ). Phím 1–4 đi nhanh ngựa số tương ứng.'],
  ['Nhiều nước đi', 'Ở bàn 2D, nếu một ngựa có nhiều nước, bấm ngựa để chọn rồi bấm ô đích. Chơi hai xúc xắc thì mỗi xúc xắc là một nước riêng, đi theo thứ tự tùy ý.'],
  ['Không đi', 'Nếu phòng bật "Cho phép không đi": bấm nút Không đi (hoặc phím P) để bỏ phần còn lại của lượt gieo thay vì đi ngựa; lượt kết thúc ngay, kể cả khi gieo 6 hoặc đổ đôi. Khi đó máy không tự đi giúp.'],
  ['Tự đi', 'Chỉ có một nước đi thì máy tự đi giúp (trừ khi phòng cho phép không đi). Hết giờ lượt thì máy đi thay; hết giờ 3 lần liên tiếp sẽ bị loại.'],
  ['Bàn 3D', 'Nút 2D / 3D ở thanh trên đổi kiểu bàn. Ở bàn 3D, kéo để xoay góc nhìn, cuộn chuột hoặc chụm hai ngón để phóng to / thu nhỏ.'],
  ['Thanh công cụ', 'Bật/tắt âm thanh, xem Diễn biến ván đấu, mở Trò chuyện hoặc Bảng điểm, và nút cửa để bỏ cuộc.'],
]

export function RulesModal({ open, onClose, settings }: { open: boolean; onClose: () => void; settings: LudoSettings }) {
  return (
    <Modal open={open} onClose={onClose} title="Hướng dẫn chơi" description="Cách thao tác, luật chơi và các tùy chọn đang áp dụng cho ván đấu." size="lg">
      <h3 className="px-5 pt-3 text-sm font-semibold text-brass-300">Cách thao tác</h3>
      <dl className="space-y-1.5 px-5 pt-2 text-sm leading-relaxed">
        {CONTROLS.map(([term, text]) => (
          <div key={term} className="flex gap-3">
            <dt className="w-28 shrink-0 font-medium text-paper-50">{term}</dt>
            <dd className="text-paper-200">{text}</dd>
          </div>
        ))}
      </dl>
      <h3 className="px-5 pt-4 text-sm font-semibold text-brass-300">Luật cơ bản</h3>
      <ul className="list-disc space-y-1 px-9 pt-2 text-sm leading-relaxed text-paper-200">
        <li>Mỗi người có 4 ngựa trong chuồng ở góc bàn. Đến lượt thì gieo xúc xắc rồi chọn một ngựa để đi.</li>
        <li>Ngựa chạy hết một vòng bàn (56 ô) tới cửa chuồng đích của mình, rồi leo các bậc 1–6.</li>
        <li>Dừng đúng ô có ngựa đối thủ thì đá ngựa đó về chuồng.</li>
        <li>Gieo 6 (hoặc đổ đôi khi chơi hai xúc xắc) được gieo thêm, tối đa 3 lần liền.</li>
        <li>Thắng khi cả 4 ngựa đứng ở các bậc 3, 4, 5, 6. Hết giờ thì xếp hạng theo điểm chuồng (tổng số bậc), rồi điểm đường đi.</li>
      </ul>
      <h3 className="px-5 pt-4 text-sm font-semibold text-brass-300">Tùy chọn của phòng này</h3>
      <dl className="divide-y divide-ink-700 overflow-y-auto px-5 py-2">
        {LUDO_FIELDS.map((field) => (
          <div key={field.key} className="flex items-start justify-between gap-4 py-2.5">
            <div className="min-w-0">
              <dt className="text-sm font-medium text-paper-50">{field.label}</dt>
              {field.help && <dd className="mt-0.5 text-xs text-paper-400">{field.help}</dd>}
            </div>
            <dd className="shrink-0 text-right text-sm font-semibold text-brass-300">{formatSetting(field, settings)}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  )
}
