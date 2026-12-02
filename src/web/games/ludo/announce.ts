// Turns freshly appended log events into one short on-screen callout (pure, no DOM).
import type { LudoEvent } from '../../../shared/games/ludo/types'

export type CalloutTone = 'gold' | 'red' | 'green' | 'grey'

export interface Callout {
  title: string
  detail: string
  tone: CalloutTone
  /** Username the callout is about (colours the badge). */
  user: string
}

function same(a: LudoEvent, b: LudoEvent): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Events of `next` that were not in `prev`. The log is append-only and capped from the front, so
 * the longest suffix of `prev` that is a prefix of `next` marks where the new events start.
 */
export function newEvents(prev: readonly LudoEvent[], next: readonly LudoEvent[]): LudoEvent[] {
  for (let k = Math.min(prev.length, next.length); k > 0; k--) {
    let ok = true
    for (let i = 0; i < k; i++) {
      if (!same(prev[prev.length - k + i], next[i])) {
        ok = false
        break
      }
    }
    if (ok) return next.slice(k)
  }
  return next.slice()
}

/** The most notable callout among `events`, or null for plain rolls and moves. */
export function calloutFor(events: readonly LudoEvent[], nameOf: (username: string) => string, me: string | null): Callout | null {
  const who = (u: string) => (u === me ? 'Bạn' : nameOf(u))
  const pick = <T extends LudoEvent['type']>(type: T) => events.find((e): e is Extract<LudoEvent, { type: T }> => e.type === type)

  const dropped = pick('dropped')
  if (dropped) return { title: 'Bị loại!', detail: `${who(dropped.user)} rời khỏi trận`, tone: 'grey', user: dropped.user }
  const capture = pick('capture')
  if (capture) return { title: 'Đá ngựa!', detail: `${who(capture.user)} đá ngựa của ${capture.victim === me ? 'bạn' : nameOf(capture.victim)} về chuồng`, tone: 'red', user: capture.user }
  const home = [...events].reverse().find((e): e is Extract<LudoEvent, { type: 'home' }> => e.type === 'home')
  if (home) return { title: `Lên bậc ${home.step}!`, detail: `${who(home.user)} đưa ngựa ${home.horse + 1} vào chuồng đích`, tone: 'gold', user: home.user }
  const enter = pick('enter')
  if (enter) return { title: 'Xuất chuồng!', detail: `${who(enter.user)} đưa ngựa ${enter.horse + 1} ra khỏi chuồng`, tone: 'green', user: enter.user }
  const pass = pick('pass')
  if (pass) {
    const detail = pass.reason === 'skip' ? 'Chọn không đi' : pass.reason === 'timeout' ? 'Hết giờ — máy đi thay' : pass.reason === 'extra_cap' ? 'Gieo thêm quá nhiều lần liền' : 'Không có nước đi'
    return { title: 'Mất lượt', detail: `${who(pass.user)}: ${detail}`, tone: 'grey', user: pass.user }
  }
  const extra = pick('extra')
  if (extra) return { title: 'Thêm lượt!', detail: `${who(extra.user)} được gieo tiếp`, tone: 'gold', user: extra.user }
  return null
}

/**
 * Whether the newest action in `log` was a roll. A roll may be followed in the same action by a
 * 'pass' (no move / extra cap) or an 'extra' event, so those are skipped; a timeout or voluntary (skip) pass is not.
 */
export function lastActionRolled(log: readonly LudoEvent[]): boolean {
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i]
    if (e.type === 'roll') return true
    if (e.type === 'extra' || (e.type === 'pass' && e.reason !== 'timeout' && e.reason !== 'skip')) continue
    return false
  }
  return false
}
