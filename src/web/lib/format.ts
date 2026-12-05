const nf = new Intl.NumberFormat('vi-VN')

export function formatNumber(n: number): string {
  return nf.format(Math.round(n))
}

/** 125 -> "2:05"; 3725 -> "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}

/** 95 -> "1 phút 35 giây". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  if (s < 60) return `${s} giây`
  const m = Math.floor(s / 60)
  if (m < 60) return s % 60 === 0 ? `${m} phút` : `${m} phút ${s % 60} giây`
  const h = Math.floor(m / 60)
  return m % 60 === 0 ? `${h} giờ` : `${h} giờ ${m % 60} phút`
}

/** Room length; 0 (UNLIMITED_DURATION) is a room without a clock. */
export function formatMinutes(minutes: number): string {
  return minutes === 0 ? 'Không giới hạn' : `${minutes} phút`
}

export function timeAgo(ts: number, now: number = Date.now()): string {
  const diff = Math.max(0, Math.round((now - ts) / 1000))
  if (diff < 45) return 'vừa xong'
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))} phút trước`
  if (diff < 86400) return `${Math.round(diff / 3600)} giờ trước`
  if (diff < 86400 * 30) return `${Math.round(diff / 86400)} ngày trước`
  return formatDate(ts)
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return Array.from(parts[0]).slice(0, 2).join('').toUpperCase()
  return (Array.from(parts[0])[0] + Array.from(parts[parts.length - 1])[0]).toUpperCase()
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}
