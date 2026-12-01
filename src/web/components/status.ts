import type { RoomStatus } from '../../shared/api'
import type { BadgeTone } from '../ui'

export const ROOM_STATUS_LABEL: Record<RoomStatus, string> = {
  waiting: 'Đang chờ',
  playing: 'Đang chơi',
  finished: 'Đã kết thúc',
}

export const ROOM_STATUS_TONE: Record<RoomStatus, BadgeTone> = {
  waiting: 'jade',
  playing: 'amber',
  finished: 'neutral',
}
