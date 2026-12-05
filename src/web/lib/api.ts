// Typed client for the HTTP contract in src/shared/api.ts. Every method returns the response DTO
// or throws ApiRequestError carrying the server's machine code.
import type {
  AnnouncementsResponse,
  AnnouncementsSeenBody,
  AvatarBody,
  ChatBody,
  DmBody,
  DmListResponse,
  DmPostResponse,
  DmThreadResponse,
  PresenceResponse,
  ChatListResponse,
  ChatPostResponse,
  VoiceIceResponse,
  VoiceSyncBody,
  VoiceSyncResponse,
  ChoiceBody,
  ReadyBody,
  CreateRoomBody,
  CurrentRoomResponse,
  DeleteAccountBody,
  EnterResponse,
  GamesResponse,
  GiphyResponse,
  JoinBody,
  KickBody,
  LeaderboardResponse,
  LoginBody,
  MatchDetailResponse,
  MatchListResponse,
  MeResponse,
  OkResponse,
  OverviewResponse,
  PasswordBody,
  ProfileBody,
  ProfileResponse,
  QuickPlayBody,
  RegisterBody,
  RoleBody,
  RoomListResponse,
  RoomResponse,
  RoomStatus,
  SettingsBody,
  SoloResultBody,
} from '../../shared/api'
import type { ApiErrorCode } from '../../shared/api'
import type { GameId } from '../../shared/games/types'
import { ApiRequestError } from './errors'

type Method = 'GET' | 'POST' | 'PATCH'

interface RequestOptions {
  signal?: AbortSignal
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

type UnauthorizedListener = () => void
const unauthorizedListeners = new Set<UnauthorizedListener>()

/** Subscribe to "session expired" signals (an `unauthorized` answer from any non-auth endpoint). */
export function onUnauthorized(fn: UnauthorizedListener): () => void {
  unauthorizedListeners.add(fn)
  return () => void unauthorizedListeners.delete(fn)
}

async function request<T>(method: Method, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
  const init: RequestInit = {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal: opts.signal,
  }
  if (method !== 'GET') {
    init.headers = { ...init.headers, 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body ?? {})
  }

  let res: Response
  try {
    res = await fetch(`/api${path}`, init)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw new ApiRequestError('aborted', 0)
    throw new ApiRequestError('network', 0)
  }

  let data: unknown = null
  const text = await res.text().catch(() => '')
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }

  if (!res.ok) {
    if (isRecord(data) && typeof data.error === 'string') {
      if (data.error === 'unauthorized' && !path.startsWith('/auth/')) unauthorizedListeners.forEach((fn) => fn())
      throw new ApiRequestError(
        data.error as ApiErrorCode,
        res.status,
        typeof data.message === 'string' ? data.message : undefined,
      )
    }
    throw new ApiRequestError(res.status >= 500 ? 'internal' : 'unknown', res.status)
  }
  return data as T
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

const enc = encodeURIComponent

export const api = {
  // Auth & account
  me: (o?: RequestOptions) => request<MeResponse>('GET', '/auth/me', undefined, o),
  register: (b: RegisterBody) => request<MeResponse>('POST', '/auth/register', b),
  login: (b: LoginBody) => request<MeResponse>('POST', '/auth/login', b),
  logout: () => request<OkResponse>('POST', '/auth/logout'),
  updateProfile: (b: ProfileBody) => request<MeResponse>('PATCH', '/account/profile', b),
  uploadAvatar: (b: AvatarBody) => request<MeResponse>('POST', '/account/avatar', b),
  removeAvatar: () => request<MeResponse>('POST', '/account/avatar/delete'),
  changePassword: (b: PasswordBody) => request<OkResponse>('POST', '/account/password', b),
  deleteAccount: (b: DeleteAccountBody) => request<OkResponse>('POST', '/account/delete', b),

  // Catalogue, profiles, rankings
  games: (o?: RequestOptions) => request<GamesResponse>('GET', '/games', undefined, o),
  user: (username: string, o?: RequestOptions) =>
    request<ProfileResponse>('GET', `/users/${enc(username)}`, undefined, o),
  userMatches: (username: string, p: { game?: GameId; cursor?: string | null } = {}, o?: RequestOptions) =>
    request<MatchListResponse>(
      'GET',
      `/users/${enc(username)}/matches${qs({ game: p.game, cursor: p.cursor })}`,
      undefined,
      o,
    ),
  match: (id: number, o?: RequestOptions) => request<MatchDetailResponse>('GET', `/matches/${id}`, undefined, o),
  leaderboard: (gameId: GameId, period: 'all' | 'week', o?: RequestOptions) =>
    request<LeaderboardResponse>('GET', `/leaderboard/${enc(gameId)}${qs({ period })}`, undefined, o),
  overview: (o?: RequestOptions) => request<OverviewResponse>('GET', '/stats/overview', undefined, o),

  // Lobby & matchmaking
  rooms: (p: { game?: GameId; status?: 'open' | RoomStatus } = {}, o?: RequestOptions) =>
    request<RoomListResponse>('GET', `/rooms${qs({ game: p.game, status: p.status })}`, undefined, o),
  createRoom: (b: CreateRoomBody) => request<RoomResponse>('POST', '/rooms', b),
  quickPlay: (b: QuickPlayBody) => request<RoomResponse>('POST', '/matchmaking/quick', b),
  myRoom: (o?: RequestOptions) => request<CurrentRoomResponse>('GET', '/me/room', undefined, o),

  // Room lifecycle
  room: (id: number, o?: RequestOptions) => request<RoomResponse>('GET', `/rooms/${id}`, undefined, o),
  sync: (id: number, o?: RequestOptions) => request<RoomResponse>('POST', `/rooms/${id}/sync`, {}, o),
  join: (id: number, b: JoinBody = {}) => request<RoomResponse>('POST', `/rooms/${id}/join`, b),
  leave: (id: number) => request<OkResponse>('POST', `/rooms/${id}/leave`),
  setRole: (id: number, b: RoleBody) => request<RoomResponse>('POST', `/rooms/${id}/role`, b),
  setReady: (id: number, b: ReadyBody) => request<RoomResponse>('POST', `/rooms/${id}/ready`, b),
  setChoice: (id: number, b: ChoiceBody) => request<RoomResponse>('POST', `/rooms/${id}/choice`, b),
  updateSettings: (id: number, b: SettingsBody) => request<RoomResponse>('PATCH', `/rooms/${id}/settings`, b),
  kick: (id: number, b: KickBody) => request<RoomResponse>('POST', `/rooms/${id}/kick`, b),
  start: (id: number) => request<RoomResponse>('POST', `/rooms/${id}/start`),
  /** Server-authoritative games: send a game intent. */
  action: (id: number, body: unknown) => request<RoomResponse>('POST', `/rooms/${id}/action`, body),
  /** Client-authoritative games: first entry returns the boards. */
  enter: (id: number) => request<EnterResponse>('POST', `/rooms/${id}/enter`),
  /** Client-authoritative games: report progress. */
  progress: (id: number, body: unknown) => request<RoomResponse>('POST', `/rooms/${id}/progress`, body),
  forfeit: (id: number) => request<OkResponse>('POST', `/rooms/${id}/forfeit`),
  /** Fire-and-forget forfeit for page exit (uses sendBeacon when available). */
  forfeitBeacon: (id: number): void => {
    const url = `/api/rooms/${id}/forfeit`
    const blob = new Blob(['{}'], { type: 'application/json' })
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(url, blob)) {
      return
    }
    void fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).catch(() => undefined)
  },

  // Chat
  chat: (id: number, after?: number, o?: RequestOptions) =>
    request<ChatListResponse>('GET', `/rooms/${id}/chat${qs({ after })}`, undefined, o),
  giphy: (q: string, offset = 0, o?: RequestOptions) =>
    request<GiphyResponse>('GET', `/giphy${qs({ q: q || undefined, offset: offset || undefined })}`, undefined, o),
  postChat: (id: number, b: ChatBody) => request<ChatPostResponse>('POST', `/rooms/${id}/chat`, b),

  // Voice
  voiceIce: (id: number) => request<VoiceIceResponse>('GET', `/rooms/${id}/voice/ice`),
  voiceSync: (id: number, b: VoiceSyncBody, o?: RequestOptions) => request<VoiceSyncResponse>('POST', `/rooms/${id}/voice/sync`, b, o),
  /** Fire-and-forget leave that survives page exit. */
  voiceLeaveBeacon: (id: number): void => {
    void fetch(`/api/rooms/${id}/voice/leave`, {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).catch(() => undefined)
  },

  // Presence & direct messages
  presence: (o?: RequestOptions) => request<PresenceResponse>('GET', '/presence', undefined, o),
  dmList: (o?: RequestOptions) => request<DmListResponse>('GET', '/dm', undefined, o),
  dmThread: (userId: number, after?: number, o?: RequestOptions) =>
    request<DmThreadResponse>('GET', `/dm/${userId}${qs({ after })}`, undefined, o),
  dmSend: (userId: number, b: DmBody) => request<DmPostResponse>('POST', `/dm/${userId}`, b),
  dmRead: (userId: number, upTo?: number) => request<OkResponse>('POST', `/dm/${userId}/read`, { upTo }),

  // Announcements
  announcements: (o?: RequestOptions) => request<AnnouncementsResponse>('GET', '/announcements', undefined, o),
  announcementsSeen: (b: AnnouncementsSeenBody) => request<OkResponse>('POST', '/announcements/seen', b),

  // Solo
  soloResult: (gameId: GameId, b: SoloResultBody) =>
    request<MatchDetailResponse>('POST', `/solo/${enc(gameId)}/results`, b),
}

export type Api = typeof api
