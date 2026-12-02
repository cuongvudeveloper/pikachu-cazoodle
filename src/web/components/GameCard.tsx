import { Link } from 'react-router-dom'
import type { GameMeta } from '../../shared/games/types'
import { accentStyle } from '../lib/accent'
import { Button, LinkButton } from '../ui'
import { BoltIcon, ChevronRightIcon, UsersIcon } from '../ui/icons'

export function playerRange(meta: Pick<GameMeta, 'minPlayers' | 'maxPlayers'>): string {
  return meta.minPlayers === meta.maxPlayers ? `${meta.maxPlayers} người` : `${meta.minPlayers}-${meta.maxPlayers} người`
}

/** Large game tile: accent-tinted lacquer panel with the quick actions of that game. */
export function GameCard({
  meta,
  liveRooms,
  onQuickPlay,
  quickLoading,
}: {
  meta: GameMeta
  liveRooms?: number
  onQuickPlay: () => void
  quickLoading?: boolean
}) {
  return (
    <article
      style={accentStyle(meta.accent)}
      className="group relative flex flex-col overflow-hidden rounded-card border border-ink-600 bg-ink-850 shadow-lift transition duration-(--duration-base) hover:-translate-y-0.5 hover:border-(--accent)/60"
    >
      <div className="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-(color:--accent) opacity-15 blur-3xl transition-opacity group-hover:opacity-25" />
      <div className="relative flex items-start gap-4 p-5">
        <div className="grid size-16 shrink-0 place-items-center rounded-card border border-(--accent)/40 bg-ink-900 text-4xl shadow-inner" aria-hidden="true">
          {meta.icon}
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-2xl font-semibold text-paper-50">
            <Link to={`/games/${meta.id}`} className="after:absolute after:inset-0 after:content-['']">
              {meta.name}
            </Link>
          </h3>
          <p className="mt-1 text-sm text-paper-300">{meta.tagline}</p>
        </div>
      </div>
      <div className="relative mt-auto flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-ink-700 bg-ink-900/60 px-5 py-3">
        <span className="inline-flex items-center gap-1.5 text-sm text-paper-200">
          <UsersIcon size={16} className="text-(color:--accent)" /> {playerRange(meta)}
        </span>
        {liveRooms !== undefined && (
          <span className="inline-flex items-center gap-1.5 text-sm text-paper-300">
            <span className="size-2 animate-pulse-dot rounded-full bg-jade-400" /> {liveRooms} phòng đang mở
          </span>
        )}
        <div className="relative z-10 ml-auto flex gap-2">
          {meta.hasSolo && (
            <LinkButton to={`/solo/${meta.id}`} variant="secondary" size="sm">
              Chơi một mình
            </LinkButton>
          )}
          <Button variant="accent" size="sm" iconLeft={<BoltIcon size={16} />} loading={quickLoading} onClick={onQuickPlay}>
            Chơi nhanh
          </Button>
          <span className="sr-only">
            <ChevronRightIcon />
          </span>
        </div>
      </div>
    </article>
  )
}
