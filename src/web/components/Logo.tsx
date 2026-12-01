import { Link } from 'react-router-dom'

/** Brass "C" token with the wordmark. */
export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={`group inline-flex items-center gap-2.5 ${className ?? ''}`} aria-label="Cazoodle - trang chủ">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true" className="transition-transform duration-(--duration-base) group-hover:rotate-[-8deg]">
        <circle cx="16" cy="16" r="14.5" fill="#171c33" stroke="#e1b75a" strokeWidth="1.5" />
        <circle cx="16" cy="16" r="10.5" fill="none" stroke="#e1b75a" strokeOpacity="0.35" strokeWidth="1" />
        <path d="M21.2 11.2A6.6 6.6 0 1016 22.6a6.6 6.6 0 005.2-2.5" fill="none" stroke="#f0d28a" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      <span className="font-display text-xl font-semibold tracking-tight text-paper-50">Cazoodle</span>
    </Link>
  )
}
