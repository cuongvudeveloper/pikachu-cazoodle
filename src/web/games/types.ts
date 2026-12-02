import type { ComponentType, LazyExoticComponent, ReactNode } from 'react'
import type { RoomMember, RoomResponse, RoomView, UserPublic } from '../../shared/api'

/** Props the room page passes to a game's match component while the room is `playing`. */
export interface MatchProps {
  /** Latest room state; refreshed by the room page's sync polling (2 s while playing). */
  room: RoomView
  /** Server time (epoch ms) from the response that produced `room`. Use useServerClock for a ticking clock. */
  serverNow: number
  /** The logged-in user (null is only possible for spectating visitors, who normally cannot reach Match). */
  me: UserPublic | null
  /** Force a sync now. */
  refresh: () => Promise<void>
  /** Hand an action/progress response back so the room page updates without waiting for the next poll. */
  onRoomUpdate: (response: RoomResponse) => void
  /** Immersive games only: the room controls (clock, standings, chat, leave) to place in the game's own header. */
  toolbar?: ReactNode
}

/** Props of the optional solo (offline) component, mounted at /solo/:gameId. */
export interface SoloProps {
  me: UserPublic | null
}

/** Props of the compact standings cell rendered next to each member in the room sidebar. */
export interface MemberProgressProps {
  member: RoomMember
  room: RoomView
}

/** Props of the optional large preview of a memberChoice option (e.g. a Ludo character). */
export interface ChoicePreviewProps {
  /** memberChoice option id. */
  id: string
  label: string
  /** Option colour, when the option defines one. */
  color: string
}

/** Props of the optional preview of one select-type setting's value (e.g. the Ludo backdrop). */
export interface SettingPreviewProps {
  /** Currently chosen option value. */
  value: string
  /** Its Vietnamese label. */
  label: string
}

export interface WebGame {
  Match: LazyExoticComponent<ComponentType<MatchProps>>
  Solo?: LazyExoticComponent<ComponentType<SoloProps>>
  MemberProgress?: ComponentType<MemberProgressProps>
  /** Large preview of a memberChoice option, shown in the waiting room while picking. */
  ChoicePreview?: ComponentType<ChoicePreviewProps>
  /** Previews shown under select settings in the room forms, keyed by setting key. */
  settingPreviews?: Readonly<Record<string, ComponentType<SettingPreviewProps>>>
  /** Full-viewport match without the site nav or the room top bar; the game renders `toolbar` itself. */
  immersive?: boolean
}
