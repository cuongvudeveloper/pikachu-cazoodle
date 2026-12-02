import type { SettingField } from '../../../shared/games/types'
import { LUDO_FIELDS } from '../../../shared/games/ludo/settings'
import { LUDO_MAX_EXTRA_TURNS, type LudoSettings } from '../../../shared/games/ludo/types'
import { Modal } from '../../ui'

/** Vietnamese text of one setting value. */
export function formatSetting(field: SettingField, settings: LudoSettings): string {
  const value = (settings as Record<string, unknown>)[field.key]
  if (field.type === 'boolean') return value ? 'Có' : 'Không'
  if (field.type === 'select') return field.options.find((o) => o.value === value)?.label ?? String(value ?? '')
  return String(value ?? field.default)
}

/** How to operate the match screen for this room's settings (keep in sync with Match.tsx, Board.tsx
 *  and Board3D.tsx). */
export function ludoControls(settings: LudoSettings): ReadonlyArray<[string, string]> {
  const twoDice = settings.dice === '2'
  const timeout = `Mỗi lượt có ${settings.turnSeconds} giây; hết giờ thì máy đi thay, hết giờ 3 lần liên tiếp thì bị loại.`
  const rows: Array<[string, string]> = [
    ['Gieo xúc xắc', 'Khi đến lượt, nút Gieo sẽ sáng lên: bấm nút hoặc nhấn phím Space / Enter.'],
    ['Đi ngựa', 'Ngựa đi được sẽ sáng lên. Bấm vào ngựa, hoặc bấm ô đích được đánh dấu (ô đỏ là nước đá ngựa đối thủ). Phím 1–4 để đi nhanh ngựa có số tương ứng.'],
    [
      'Nhiều nước đi',
      'Ở bàn 2D, nếu một ngựa có nhiều nước, bấm ngựa để chọn rồi bấm ô đích.' +
        (twoDice ? ' Mỗi xúc xắc là một nước riêng, đi theo thứ tự tùy ý.' : ''),
    ],
  ]
  if (settings.allowPass) {
    rows.push([
      'Không đi',
      'Bấm nút Không đi (hoặc phím P) để bỏ phần còn lại của lượt thay vì đi ngựa; lượt kết thúc ngay, kể cả khi gieo được 6' +
        (twoDice ? ' hoặc đổ đôi.' : '.'),
    ])
    rows.push(['Tự đi', `Máy không tự đi giúp, kể cả khi chỉ có một nước đi. ${timeout}`])
  } else {
    rows.push(['Tự đi', `Chỉ có một nước đi thì máy tự đi giúp. ${timeout}`])
  }
  rows.push(
    ['Bàn 3D', 'Nút 2D / 3D ở thanh trên đổi kiểu bàn. Ở bàn 3D, kéo để xoay góc nhìn, cuộn chuột hoặc chụm hai ngón để phóng to / thu nhỏ.'],
    ['Thanh công cụ', 'Bật/tắt âm thanh, xem Diễn biến, mở Trò chuyện hoặc Bảng điểm, và bấm nút cửa để bỏ cuộc.'],
  )
  return rows
}

/** The rules that apply in this room, one sentence each (follows docs/games/ludo.md). */
export function ludoRules(settings: LudoSettings): string[] {
  const twoDice = settings.dice === '2'
  const rules = [
    settings.startWithHorse
      ? 'Mỗi người có 4 ngựa: 1 ngựa đứng sẵn ở cửa xuất chuồng, 3 ngựa còn lại trong chuồng ở góc bàn.'
      : 'Mỗi người có 4 ngựa trong chuồng ở góc bàn.',
    twoDice
      ? 'Mỗi lượt gieo 2 xúc xắc. Mỗi viên là một nước đi riêng, đi theo thứ tự tùy ý; viên nào không đi được thì bỏ.'
      : 'Mỗi lượt gieo 1 xúc xắc rồi chọn một ngựa đi đúng số đã gieo.',
    (settings.exit === '1-6' ? 'Gieo được 1 hoặc 6 thì đưa được một ngựa ra cửa chuồng.' : 'Phải gieo được 6 mới đưa được một ngựa ra cửa chuồng.') +
      (twoDice ? ' Đổ đôi 6 thì ra được hai ngựa.' : ''),
    'Ngựa chạy hết một vòng bàn (56 ô) tới cửa chuồng đích của mình, rồi leo các bậc 1–6.',
    settings.home === 'free'
      ? 'Lên chuồng theo số gieo: ngựa leo thẳng lên các bậc theo số đã gieo, tối đa bậc 6.'
      : 'Lên chuồng đúng số: ngựa không được đi quá cửa chuồng đích; đứng ở cửa gieo n thì lên bậc n, từ bậc k phải gieo đúng k + 1 mới lên bậc tiếp theo.',
    settings.jump
      ? 'Được nhảy qua ngựa khác đứng trên đường.'
      : 'Không được vượt qua bất kỳ ngựa nào đứng chắn đường, kể cả trong chuồng đích.',
    'Dừng đúng ô có ngựa đối thủ thì đá ngựa đó về chuồng; đi ngang qua thì không đá. Không được dừng trên ô có ngựa của mình.',
    settings.captureOnStart
      ? 'Khi xuất chuồng, bạn đá luôn ngựa đối thủ đang đứng ở cửa xuất chuồng của mình.'
      : 'Ngựa đối thủ đứng ở cửa xuất chuồng của bạn sẽ chặn cửa, bạn không xuất chuồng được.',
  ]
  if (settings.reverse === 'capture')
    rules.push('Ngựa trên đường được đi lùi theo số gieo, nhưng chỉ khi lùi để đá ngựa đối thủ. Không lùi quá ô xuất phát và không lùi trong chuồng đích.')
  else if (settings.reverse === 'any')
    rules.push('Ngựa trên đường được đi lùi theo số gieo tùy ý. Không lùi quá ô xuất phát và không lùi trong chuồng đích.')
  else rules.push('Không được đi lùi.')
  rules.push(`${twoDice ? 'Đổ đôi' : 'Gieo 6'} được gieo thêm, tối đa ${LUDO_MAX_EXTRA_TURNS} lần liền.`)
  if (settings.allowPass) rules.push('Được chọn Không đi để bỏ lượt dù còn nước đi; khi đó lượt kết thúc ngay và không được gieo thêm.')
  rules.push(
    `Mỗi lượt có ${settings.turnSeconds} giây. Hết giờ thì máy đi thay; hết giờ 3 lần liên tiếp thì bị loại khỏi trận.`,
    'Thắng khi cả 4 ngựa đứng ở các bậc 3, 4, 5, 6. Nếu trận hết giờ thì xếp hạng theo điểm chuồng (tổng số bậc), rồi đến điểm đường.',
  )
  return rules
}

export function RulesModal({ open, onClose, settings }: { open: boolean; onClose: () => void; settings: LudoSettings }) {
  const controls = ludoControls(settings)
  const rules = ludoRules(settings)
  return (
    <Modal open={open} onClose={onClose} title="Hướng dẫn chơi" description="Cách thao tác, luật chơi và các tùy chọn đang áp dụng cho trận này." size="lg">
      <h3 className="px-5 pt-3 text-sm font-semibold text-brass-300">Cách thao tác</h3>
      <dl className="space-y-1.5 px-5 pt-2 text-sm leading-relaxed">
        {controls.map(([term, text]) => (
          <div key={term} className="flex gap-3">
            <dt className="w-28 shrink-0 font-medium text-paper-50">{term}</dt>
            <dd className="text-paper-200">{text}</dd>
          </div>
        ))}
      </dl>
      <h3 className="px-5 pt-4 text-sm font-semibold text-brass-300">Luật của phòng này</h3>
      <ul className="list-disc space-y-1 px-9 pt-2 text-sm leading-relaxed text-paper-200">
        {rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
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
