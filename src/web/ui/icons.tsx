import type { ReactNode, SVGProps } from 'react'

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number }

function make(name: string, body: ReactNode) {
  const Icon = ({ size = 20, ...rest }: IconProps) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {body}
    </svg>
  )
  Icon.displayName = `${name}Icon`
  return Icon
}

export const CrownIcon = make('Crown', <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" />)
export const UsersIcon = make(
  'Users',
  <>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
    <path d="M16 5.2a3 3 0 010 5.6M18 14.8c1.8.7 3 2.4 3 5.2" />
  </>,
)
export const UserIcon = make(
  'User',
  <>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c0-4 3.4-6.2 7.5-6.2s7.5 2.2 7.5 6.2" />
  </>,
)
export const EyeIcon = make(
  'Eye',
  <>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </>,
)
export const PlayIcon = make('Play', <path d="M7 4.5v15l12-7.5-12-7.5z" />)
export const PlusIcon = make('Plus', <path d="M12 5v14M5 12h14" />)
export const CopyIcon = make(
  'Copy',
  <>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" />
  </>,
)
export const CheckIcon = make('Check', <path d="M4.5 12.5l5 5L19.5 7" />)
export const XIcon = make('X', <path d="M6 6l12 12M18 6L6 18" />)
export const BellIcon = make('Bell', <path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15L6 16zM10 20.5a2 2 0 004 0" />)
export const ChatIcon = make('Chat', <path d="M4 5h16v11H9l-5 4V5z" />)
export const SendIcon = make('Send', <path d="M4 12L20 4l-6 16-3-7-7-1z" />)
export const LogoutIcon = make(
  'Logout',
  <>
    <path d="M10 4H5a1 1 0 00-1 1v14a1 1 0 001 1h5" />
    <path d="M15 8l4 4-4 4M19 12H9" />
  </>,
)
export const SettingsIcon = make(
  'Settings',
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />
  </>,
)
export const TrophyIcon = make(
  'Trophy',
  <>
    <path d="M7 4h10v5a5 5 0 01-10 0V4z" />
    <path d="M7 6H4v1.5A3.5 3.5 0 007.5 11M17 6h3v1.5a3.5 3.5 0 01-3.5 3.5M12 14v4M8 20h8" />
  </>,
)
export const ClockIcon = make(
  'Clock',
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>,
)
export const LockIcon = make(
  'Lock',
  <>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
    <path d="M8 10.5V8a4 4 0 018 0v2.5" />
  </>,
)
export const BoltIcon = make('Bolt', <path d="M13 3L5 13.5h6L10 21l8-10.5h-6L13 3z" />)
export const DoorIcon = make(
  'Door',
  <>
    <path d="M6 20V5a1 1 0 011-1h9a1 1 0 011 1v15M4 20h16" />
    <circle cx="13.5" cy="12.5" r=".8" fill="currentColor" />
  </>,
)
export const RefreshIcon = make('Refresh', <path d="M20 11a8 8 0 10-2.3 6M20 5v6h-6" />)
export const MenuIcon = make('Menu', <path d="M4 7h16M4 12h16M4 17h16" />)
export const WarningIcon = make(
  'Warning',
  <>
    <path d="M12 4l9 16H3L12 4z" />
    <path d="M12 10v4.5M12 17.2v.1" />
  </>,
)
export const InfoIcon = make(
  'Info',
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5M12 8v.1" />
  </>,
)
export const DiceIcon = make(
  'Dice',
  <>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <circle cx="9" cy="9" r=".9" fill="currentColor" />
    <circle cx="15" cy="15" r=".9" fill="currentColor" />
    <circle cx="12" cy="12" r=".9" fill="currentColor" />
  </>,
)
export const ChevronRightIcon = make('ChevronRight', <path d="M9 5l7 7-7 7" />)
export const ChevronDownIcon = make('ChevronDown', <path d="M5 9l7 7 7-7" />)
export const LinkIcon = make(
  'Link',
  <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.7l1-1" />,
)
export const TrashIcon = make(
  'Trash',
  <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6" />,
)
export const EditIcon = make('Edit', <path d="M4 20l1-4L16.5 4.5a2 2 0 013 3L8 19l-4 1zM14 7l3 3" />)
export const StarIcon = make('Star', <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8L12 3.5z" />)
export const SwordsIcon = make('Swords', <path d="M5 5l9 9M5 5v4l1 1 2-2M19 5l-9 9M19 5v4l-1 1-2-2M7 17l-3 3M17 17l3 3M9 15l-2 2M15 15l2 2" />)
export const MicIcon = make('Mic', <path d="M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5.5 11a6.5 6.5 0 0013 0M12 17.5V21" />)
export const MicOffIcon = make('MicOff', <path d="M15 9.5V6a3 3 0 00-5.8-1.1M9 9v2a3 3 0 004.7 2.5M5.5 11a6.5 6.5 0 0010.6 5M18.5 11a6.4 6.4 0 01-.6 2.7M12 17.5V21M4 4l16 16" />)
export const SpeakerIcon = make('Speaker', <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5zM15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" />)
export const SpeakerOffIcon = make('SpeakerOff', <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5zM16 9.5l5 5M21 9.5l-5 5" />)
export const HeadsetIcon = make('Headset', <path d="M4 14v-2a8 8 0 0116 0v2M4 14h3v6H5a1 1 0 01-1-1v-5zM20 14h-3v6h2a1 1 0 001-1v-5z" />)
