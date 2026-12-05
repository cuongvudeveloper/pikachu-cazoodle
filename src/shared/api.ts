// HTTP API contract between the Worker (src/worker) and the SPA (src/web).
// Every route is JSON under /api. Errors are `ApiError` with a stable machine `error` code;
// the web client maps codes to Vietnamese text. Times are epoch milliseconds (numbers).
//
// Route table (auth: "user" = session cookie required, "opt" = optional):
//
//  Auth & account
//   GET    /api/auth/me                        opt   -> MeResponse
//   POST   /api/auth/register  RegisterBody    -     -> MeResponse (sets cookie)
//   POST   /api/auth/login     LoginBody       -     -> MeResponse (sets cookie)
//   POST   /api/auth/logout                    opt   -> OkResponse (clears cookie)
//   PATCH  /api/account/profile ProfileBody    user  -> MeResponse
//   POST   /api/account/password PasswordBody  user  -> OkResponse (revokes other sessions)
//   POST   /api/account/delete  DeleteAccountBody user -> OkResponse
//
//  Catalogue, profiles, history, rankings
//   GET    /api/games                          -     -> GamesResponse
//   GET    /api/users/:username                opt   -> ProfileResponse
//   GET    /api/users/:username/matches?game=&cursor=  opt -> MatchListResponse
//   GET    /api/matches/:id                    opt   -> MatchDetailResponse
//   GET    /api/leaderboard/:gameId?period=all|week   opt -> LeaderboardResponse
//   GET    /api/stats/overview                 -     -> OverviewResponse
//
//  Lobby & matchmaking
//   GET    /api/rooms?game=&status=open|playing|finished   opt -> RoomListResponse
//   POST   /api/rooms          CreateRoomBody  user  -> RoomResponse
//   POST   /api/matchmaking/quick QuickPlayBody user -> RoomResponse (joins or creates)
//   GET    /api/me/room                        user  -> CurrentRoomResponse
//
//  Room lifecycle (members)
//   GET    /api/rooms/:id                      opt   -> RoomResponse (read-only preview for non-members)
//   POST   /api/rooms/:id/sync                 user  -> RoomResponse (heartbeat + lazy reconcile)
//   POST   /api/rooms/:id/join   JoinBody      user  -> RoomResponse
//   POST   /api/rooms/:id/leave                user  -> OkResponse
//   POST   /api/rooms/:id/role   RoleBody      user  -> RoomResponse   (waiting only)
//   POST   /api/rooms/:id/choice ChoiceBody    user  -> RoomResponse   (waiting only)
//   POST   /api/rooms/:id/ready  ReadyBody     user  -> RoomResponse   (waiting only, contestants)
//   PATCH  /api/rooms/:id/settings SettingsBody user -> RoomResponse   (owner, waiting only)
//   POST   /api/rooms/:id/kick   KickBody      user  -> RoomResponse   (owner, waiting only)
//   POST   /api/rooms/:id/start                user  -> RoomResponse   (owner; every other contestant ready)
//   POST   /api/rooms/:id/action  <game body>  user  -> RoomResponse   (authority 'server')
//   POST   /api/rooms/:id/enter                user  -> EnterResponse  (authority 'client': first entry only)
//   POST   /api/rooms/:id/progress <game body> user  -> RoomResponse   (authority 'client')
//   POST   /api/rooms/:id/forfeit              user  -> OkResponse     (also sent as a beacon on page exit)
//   GET    /api/rooms/:id/chat?after=          user  -> ChatListResponse
//   POST   /api/rooms/:id/chat   ChatBody      user  -> ChatPostResponse
//   POST   /api/rooms/:id/voice/sync VoiceSyncBody user -> VoiceSyncResponse (join/heartbeat + signalling)
//   POST   /api/rooms/:id/voice/leave          user  -> OkResponse     (also sent as a beacon on page exit)
//   GET    /api/rooms/:id/voice/ice            user  -> VoiceIceResponse (STUN/TURN servers for this session)
//
//  Presence & direct messages
//   GET    /api/presence                       user  -> PresenceResponse (online users + unread DM total)
//   GET    /api/dm                             user  -> DmListResponse
//   GET    /api/dm/:userId?after=              user  -> DmThreadResponse
//   POST   /api/dm/:userId      DmBody         user  -> DmPostResponse
//   POST   /api/dm/:userId/read {upTo?}        user  -> OkResponse
//
//  Announcements (rows are inserted directly in D1 by an admin)
//   GET    /api/announcements                  opt   -> AnnouncementsResponse
//   POST   /api/announcements/seen AnnouncementsSeenBody user -> OkResponse
//
//  Solo play
//   POST   /api/solo/:gameId/results SoloResultBody user -> MatchDetailResponse (history only, unranked)
//
// Non-GET requests must be same-origin (CSRF guard) and carry a JSON body (may be `{}`).

import type { GameId, GameMeta, GameSettings } from './games/types'

// ---------------------------------------------------------------------------------------------
// Common
// ---------------------------------------------------------------------------------------------

export interface ApiError {
  error: ApiErrorCode
  message?: string
}

export type ApiErrorCode =
  | 'bad_request'
  | 'invalid_body'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'payload_too_large'
  | 'csrf'
  | 'internal'
  // auth
  | 'invalid_credentials'
  | 'username_taken'
  | 'invalid_username'
  | 'invalid_password'
  | 'wrong_password'
  | 'invalid_image'
  // rooms
  | 'room_full'
  | 'room_not_waiting'
  | 'room_finished'
  | 'room_password'
  | 'locked_in_match'
  | 'not_owner'
  | 'not_member'
  | 'not_player'
  | 'min_players'
  | 'players_not_ready'
  | 'choice_taken'
  | 'invalid_choice'
  | 'not_playing'
  | 'eliminated'
  // game actions
  | 'invalid_action'
  | 'illegal_move'
  | 'wrong_phase'
  | 'not_your_turn'
  | 'game_over'
  | 'not_supported'
  // giphy
  | 'giphy_not_configured'
  | 'giphy_error'
  // voice
  | 'voice_quota_exceeded'

export interface OkResponse {
  ok: true
}

// ---------------------------------------------------------------------------------------------
// Users, auth, profiles
// ---------------------------------------------------------------------------------------------

export interface UserPublic {
  id: number
  username: string
  displayName: string
  /** Hex colour of the generated avatar. */
  avatarColor: string
  /** Uploaded profile picture (same-origin, versioned), or null to show the initials on avatarColor. */
  avatarUrl: string | null
  createdAt: number
}

export interface MeResponse {
  user: (UserPublic & { bio: string }) | null
}

export interface RegisterBody {
  username: string
  password: string
  displayName?: string
}

export interface LoginBody {
  username: string
  password: string
}

export interface ProfileBody {
  displayName?: string
  bio?: string
  avatarColor?: string
}

/** POST /api/account/avatar: the picture as a data URL (image/webp, image/jpeg or image/png, at most 40 KB decoded). */
export interface AvatarBody {
  image: string
}

export interface PasswordBody {
  currentPassword: string
  newPassword: string
}

export interface DeleteAccountBody {
  password: string
}

/** Per-user, per-game aggregate maintained when a match is recorded. */
export interface GameStats {
  gameId: GameId
  played: number
  wins: number
  /** Ranked matches only. */
  rankedPlayed: number
  bestScore: number
  totalScore: number
  /** Elo-style rating (starts at 1000). */
  rating: number
  totalSeconds: number
  lastPlayedAt: number | null
}

export interface ProfileResponse {
  user: UserPublic & { bio: string; lastSeenAt: number | null }
  stats: GameStats[]
  recent: MatchSummary[]
}

// ---------------------------------------------------------------------------------------------
// Matches, history, rankings
// ---------------------------------------------------------------------------------------------

export type MatchMode = 'room' | 'solo'

export interface MatchParticipant {
  user: UserPublic
  /** 1-based, ties share a placement. */
  placement: number
  score: number
  eliminated: boolean
  /** Rating change applied by this match (0 for unranked). */
  ratingDelta: number
  /** Game-specific numbers for display, e.g. { level: 4 } or { horsesFinished: 3 }. */
  details: Record<string, number>
}

export interface MatchSummary {
  id: number
  gameId: GameId
  mode: MatchMode
  roomId: number | null
  roomName: string | null
  ranked: boolean
  startedAt: number
  endedAt: number
  durationSeconds: number
  participants: MatchParticipant[]
}

export interface MatchListResponse {
  matches: MatchSummary[]
  nextCursor: string | null
}

export interface MatchDetailResponse {
  match: MatchSummary
}

export interface LeaderboardEntry {
  rank: number
  user: UserPublic
  rating: number
  played: number
  wins: number
  bestScore: number
  totalScore: number
}

export interface LeaderboardResponse {
  gameId: GameId
  period: 'all' | 'week'
  metric: 'rating' | 'totalScore'
  entries: LeaderboardEntry[]
}

export interface OverviewResponse {
  players: number
  matchesToday: number
  liveRooms: number
  perGame: Array<{ gameId: GameId; liveRooms: number; matches: number }>
}

export interface GamesResponse {
  games: GameMeta[]
}

// ---------------------------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------------------------

export type RoomStatus = 'waiting' | 'playing' | 'finished'
export type MemberRole = 'player' | 'spectator'
/** ready: seated, match not entered yet; playing: in the match; eliminated: out (score kept). */
export type MemberState = 'ready' | 'playing' | 'eliminated'

export interface RoomSummary {
  id: number
  name: string
  gameId: GameId
  status: RoomStatus
  hasPassword: boolean
  owner: UserPublic | null
  players: number
  spectators: number
  maxPlayers: number
  durationMinutes: number
  createdAt: number
  startedAt: number | null
}

export interface RoomListResponse {
  rooms: RoomSummary[]
}

export interface RoomMember {
  user: UserPublic
  role: MemberRole
  state: MemberState
  /** memberChoice option id, or null. */
  choice: string | null
  /** Waiting room: the contestant confirmed they are ready (the owner never needs to). */
  ready: boolean
  joinedAt: number
  /** Heartbeat within the last 30 s. */
  online: boolean
  /**
   * Game progress for client-authoritative games (Pikachu: score, level, pieces...). Live board
   * details of OTHER contestants are stripped while the viewer is an active contestant.
   */
  progress: unknown | null
}

export interface RoomView {
  id: number
  name: string
  gameId: GameId
  status: RoomStatus
  hasPassword: boolean
  ownerId: number | null
  durationMinutes: number
  settings: GameSettings
  createdAt: number
  startedAt: number | null
  /** startedAt + duration; null while waiting. */
  endsAt: number | null
  endedAt: number | null
  members: RoomMember[]
  /** Server-authoritative state (Ludo); null otherwise. Never contains secrets. */
  gameState: unknown | null
  /** Set once the match is recorded (status finished). */
  matchId: number | null
  /** The caller's membership, null for visitors. */
  me: { role: MemberRole; state: MemberState; isOwner: boolean } | null
}

export interface RoomResponse {
  room: RoomView
  serverNow: number
  /** Id of the newest chat message of the room (0 = none or the caller is not a member); drives the unread badge. */
  chatLastId: number
}

export interface CurrentRoomResponse {
  room: RoomSummary | null
  /** True when the caller is an active contestant of a running match (cannot leave/join others). */
  locked: boolean
}

export interface CreateRoomBody {
  gameId: GameId
  name: string
  /** 6..64 chars; omitted or empty = public room. */
  password?: string
  durationMinutes: number
  /** Untrusted; parsed with the game's fields. */
  settings?: Record<string, unknown>
}

export interface QuickPlayBody {
  gameId: GameId
}

export interface JoinBody {
  password?: string
  /** Join as spectator even if a player seat is free. */
  asSpectator?: boolean
}

export interface RoleBody {
  role: MemberRole
}

export interface ReadyBody {
  ready: boolean
}

export interface ChoiceBody {
  /** Option id, or null to clear. */
  choice: string | null
}

export interface SettingsBody {
  settings?: Record<string, unknown>
  durationMinutes?: number
  name?: string
}

export interface KickBody {
  userId: number
}

/** Client-authoritative match entry (Pikachu). The boards are only ever sent here. */
export interface EnterResponse {
  boards: unknown
  settings: GameSettings
  startedAt: number
  endsAt: number
  serverNow: number
}

// ---------------------------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------------------------

export interface ChatMessage {
  id: number
  user: UserPublic
  /** Plain text (max 300 chars), or `gif:<url>` for a GIF whose URL is on the Giphy host allow-list (see shared/giphy.ts). */
  text: string
  createdAt: number
}

export interface GiphyGif {
  id: string
  /** Full animation (fixed height). */
  url: string
  /** Small downsampled still/animation for the picker grid. */
  preview: string
  width: number
  height: number
}

export interface GiphyResponse {
  gifs: GiphyGif[]
}

export interface ChatListResponse {
  messages: ChatMessage[]
}

export interface ChatBody {
  text: string
}

export interface ChatPostResponse {
  message: ChatMessage
}

// ---------------------------------------------------------------------------------------------
// Voice (WebRTC peer-to-peer; the server only relays the SDP offers and answers)
// ---------------------------------------------------------------------------------------------

export type VoiceSignalKind = 'offer' | 'answer'

/** Max SDP length (UTF-16 units) and signals per sync. */
export const VOICE_SDP_MAX = 12_000
export const VOICE_SIGNALS_PER_SYNC = 4

export interface VoiceOutgoingSignal {
  to: number
  kind: VoiceSignalKind
  sdp: string
  /** ICE ufrag of the offer: its own for an offer, the answered offer's for an answer. */
  ref: string
}

export interface VoiceSyncBody {
  micOn: boolean
  /** First sync of a new client session: the server starts a new joinedAt even if the old row is still fresh. */
  fresh?: boolean
  /** Highest incoming signal id already handled: those are deleted and not sent again. */
  after: number
  signals: VoiceOutgoingSignal[]
}

export interface VoiceParticipant {
  userId: number
  /** Changes on every fresh join: a peer rebuilds its connection when it changes. */
  joinedAt: number
  micOn: boolean
}

export interface VoiceSignal {
  id: number
  from: number
  kind: VoiceSignalKind
  sdp: string
  ref: string
}

export interface VoiceIceServer {
  urls: string[]
  username?: string
  credential?: string
}

export interface VoiceIceResponse {
  iceServers: VoiceIceServer[]
  /** A TURN relay is included (short-lived credentials): links work even through strict NATs. */
  relay: boolean
}

export interface VoiceSyncResponse {
  /** Active participants, the caller included. */
  participants: VoiceParticipant[]
  signals: VoiceSignal[]
}

// ---------------------------------------------------------------------------------------------
// Presence & direct messages
// ---------------------------------------------------------------------------------------------

export interface OnlineUser {
  user: UserPublic
  /** The open (waiting or playing) room the user is in, or null when in the lobby. `role` tells a watcher from a player. */
  room: { id: number; gameId: GameId; name: string; status: 'waiting' | 'playing'; role: 'player' | 'spectator' } | null
}

export interface PresenceResponse {
  users: OnlineUser[]
  /** Total unread direct messages of the caller. */
  unreadDm: number
  serverNow: number
}

/** A site-wide announcement. `body` is plain text (line breaks are significant, never HTML). */
export interface Announcement {
  id: number
  title: string
  body: string
  publishedAt: number
}

export interface AnnouncementsResponse {
  /** Newest first (by id). */
  announcements: Announcement[]
  /** Highest id the signed-in caller has opened; null for visitors (the client keeps theirs locally). */
  seenId: number | null
}

export interface AnnouncementsSeenBody {
  /** Highest announcement id the client displayed. */
  upTo: number
}

export interface DirectMessage {
  id: number
  fromId: number
  /** Same format as room chat: plain text (max 300) or `gif:<giphy url>`. */
  text: string
  createdAt: number
}

export interface DmConversation {
  peer: UserPublic
  last: DirectMessage
  unread: number
}

export interface DmListResponse {
  conversations: DmConversation[]
}

export interface DmThreadResponse {
  peer: UserPublic
  messages: DirectMessage[]
}

export interface DmBody {
  text: string
}

export interface DmPostResponse {
  message: DirectMessage
}

// ---------------------------------------------------------------------------------------------
// Solo
// ---------------------------------------------------------------------------------------------

export interface SoloResultBody {
  score: number
  level: number
  durationSeconds: number
  /** 'cleared' (all levels), 'time_up', 'no_shuffles', 'quit'. */
  outcome: string
}
