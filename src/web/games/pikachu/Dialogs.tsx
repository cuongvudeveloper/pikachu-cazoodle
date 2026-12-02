import { Link } from 'react-router-dom'
import type { GameOverReason } from '../../../shared/games/pikachu/game'
import { PIKACHU_LEVELS } from '../../../shared/games/pikachu/board'
import { Button, Modal } from '../../ui'
import { formatNumber } from '../../lib/format'
import type { SizeMode } from './storage'

export type PikachuDialog =
  | { kind: 'cleared'; level: number; bonus: number; score: number }
  | { kind: 'over'; reason: GameOverReason; score: number; level: number }
  | { kind: 'replay' }
  | { kind: 'size' }

export interface DialogsProps {
  dialog: PikachuDialog | null
  mode: 'solo' | 'room'
  onClose: () => void
  onContinue: () => void
  onReplay: () => void
  onSizeMode: (mode: SizeMode) => void
  sizeMode: SizeMode
  cols: number
  rows: number
  /** Solo, logged out: remind the player that the result is not saved. */
  anonymousHint: boolean
}

function Strong({ children }: { children: React.ReactNode }) {
  return <b className="font-semibold text-paper-50">{children}</b>
}

function OverBody({ dialog, anonymousHint }: { dialog: Extract<PikachuDialog, { kind: 'over' }>; anonymousHint: boolean }) {
  const score = <Strong>{formatNumber(dialog.score)}</Strong>
  return (
    <div className="space-y-3 text-paper-200">
      {dialog.reason === 'cleared' && (
        <p>Bạn đã qua hết {PIKACHU_LEVELS} bàn. Tổng điểm: {score}</p>
      )}
      {dialog.reason === 'no_shuffles' && (
        <p>Không còn cặp nào nối được và bạn đã hết lượt đổi. Điểm: {score}</p>
      )}
      {dialog.reason === 'time_up' && <p>Thời gian của bàn {dialog.level} đã hết. Điểm: {score}</p>}
      {anonymousHint && dialog.score > 0 && (
        <p className="text-sm text-paper-300">
          <Link to="/login?next=%2Fsolo%2Fpikachu" className="font-semibold text-brass-300 hover:underline">
            Đăng nhập để lưu kết quả
          </Link>{' '}
          vào lịch sử của bạn.
        </p>
      )}
    </div>
  )
}

const OVER_TITLE: Record<GameOverReason, string> = {
  cleared: 'Hoàn thành!',
  no_shuffles: 'Hết lượt đổi',
  time_up: 'Hết giờ',
}

/** All Pikachu modals; while any is open the owner pauses the level clock. */
export function PikachuDialogs({
  dialog,
  mode,
  onClose,
  onContinue,
  onReplay,
  onSizeMode,
  sizeMode,
  cols,
  rows,
  anonymousHint,
}: DialogsProps) {
  if (!dialog) return null

  if (dialog.kind === 'cleared') {
    return (
      <Modal
        open
        onClose={onContinue}
        dismissible={false}
        size="sm"
        title={`Qua bàn ${dialog.level}`}
        footer={
          <Button data-autofocus onClick={onContinue}>
            Bàn tiếp theo
          </Button>
        }
      >
        <p className="text-paper-200">
          Thưởng thời gian: <Strong>+{formatNumber(dialog.bonus)}</Strong> điểm.
          <br />
          Tổng điểm: <Strong>{formatNumber(dialog.score)}</Strong>
        </p>
      </Modal>
    )
  }

  if (dialog.kind === 'over') {
    return (
      <Modal
        open
        onClose={onClose}
        size="sm"
        title={OVER_TITLE[dialog.reason]}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Đóng
            </Button>
            {mode === 'solo' && (
              <Button data-autofocus onClick={onReplay}>
                Chơi lại
              </Button>
            )}
          </>
        }
      >
        <OverBody dialog={dialog} anonymousHint={anonymousHint} />
      </Modal>
    )
  }

  if (dialog.kind === 'replay') {
    return (
      <Modal
        open
        onClose={onClose}
        size="sm"
        title="Chơi lại?"
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Tiếp tục
            </Button>
            <Button onClick={onReplay}>Chơi lại</Button>
          </>
        }
      >
        <p className="text-paper-200">Trận hiện tại sẽ bị hủy và bạn chơi lại từ bàn 1.</p>
      </Modal>
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Cỡ bàn"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
          <Button variant={sizeMode === 'auto' ? 'primary' : 'secondary'} onClick={() => onSizeMode('auto')}>
            Tự động
          </Button>
          <Button variant={sizeMode === 'full' ? 'primary' : 'secondary'} onClick={() => onSizeMode('full')}>
            Đầy đủ 16×9
          </Button>
        </>
      }
    >
      <div className="space-y-2 text-sm text-paper-200">
        <p>
          Đang chơi bàn <Strong>{cols}×{rows}</Strong>.
        </p>
        <p>
          Chế độ tự động chọn bàn lớn nhất mà bạn vẫn bấm chính xác được bằng ngón tay. Bàn đầy đủ 16×9 như trên máy tính
          sẽ có ô nhỏ hơn nhiều trên điện thoại.
        </p>
        <p className="text-paper-300">
          <i>Đổi cỡ sẽ chơi lại bàn hiện tại; điểm và số bàn được giữ nguyên.</i>
        </p>
      </div>
    </Modal>
  )
}
