import type { RoomMember, RoomView, UserPublic } from '../../src/shared/api'
import type { GameMeta } from '../../src/shared/games/types'

export function user(id: number, name = `user${id}`): UserPublic {
  return { id, username: name, displayName: name, avatarColor: '#e1b75a', avatarUrl: null, createdAt: 0 }
}

export function member(id: number, over: Partial<RoomMember> = {}): RoomMember {
  return { user: user(id), role: 'player', state: 'ready', choice: null, ready: false, joinedAt: id, online: true, progress: null, ...over }
}

export const ludoLikeMeta: GameMeta = {
  id: 'ludo',
  name: 'Cờ cá ngựa',
  tagline: 'Tung xúc xắc',
  description: 'Mô tả',
  accent: '#d24a3e',
  icon: '🎲',
  minPlayers: 2,
  maxPlayers: 4,
  defaultDurationMinutes: 10,
  authority: 'server',
  hasSolo: false,
  rules: ['Luật 1'],
  rankingMetric: 'rating',
  fields: [
    { key: 'turnSeconds', label: 'Thời gian mỗi lượt (giây)', type: 'number', min: 10, max: 60, step: 5, default: 30 },
    { key: 'extraTurn', label: 'Thêm lượt khi tung 6', type: 'boolean', default: true },
    { key: 'speed', label: 'Tốc độ', type: 'select', default: 'normal', options: [{ value: 'normal', label: 'Bình thường' }, { value: 'fast', label: 'Nhanh' }] },
  ],
  memberChoice: {
    label: 'Chọn nhân vật',
    unique: true,
    options: [
      { id: 'a', label: 'Sói', badge: 'S', color: '#fff' },
      { id: 'b', label: 'Gấu', badge: 'G', color: '#000' },
    ],
  },
}

export function room(over: Partial<RoomView> = {}): RoomView {
  return {
    id: 7,
    name: 'Phòng thử',
    gameId: 'ludo',
    status: 'waiting',
    hasPassword: false,
    ownerId: 1,
    durationMinutes: 10,
    settings: { turnSeconds: 30, extraTurn: true, speed: 'normal' },
    createdAt: 0,
    startedAt: null,
    endsAt: null,
    endedAt: null,
    members: [member(1), member(2)],
    gameState: null,
    matchId: null,
    me: { role: 'player', state: 'ready', isOwner: true },
    ...over,
  }
}
