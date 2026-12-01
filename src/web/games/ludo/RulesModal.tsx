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

export function RulesModal({ open, onClose, settings }: { open: boolean; onClose: () => void; settings: LudoSettings }) {
  return (
    <Modal open={open} onClose={onClose} title="Luật của phòng này" description="Luật chơi và các tùy chọn đang áp dụng cho ván đấu." size="lg">
      <ul className="list-disc space-y-1 px-9 pt-3 text-sm leading-relaxed text-paper-200">
        <li>Mỗi người có 4 ngựa trong chuồng ở góc bàn. Đến lượt thì gieo xúc xắc rồi chọn một ngựa để đi.</li>
        <li>Ngựa chạy hết một vòng bàn (56 ô) tới cửa chuồng đích của mình, rồi leo các bậc 1–6.</li>
        <li>Dừng đúng ô có ngựa đối thủ thì đá ngựa đó về chuồng.</li>
        <li>Gieo 6 (hoặc đổ đôi khi chơi hai xúc xắc) được gieo thêm, tối đa 3 lần liền.</li>
        <li>Thắng khi cả 4 ngựa đứng ở các bậc 3, 4, 5, 6. Hết giờ thì xếp hạng theo điểm chuồng (tổng số bậc), rồi điểm đường đi.</li>
      </ul>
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
