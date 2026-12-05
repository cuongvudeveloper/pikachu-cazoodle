// Pure timing and path helpers for the Cờ tỷ phú animations (no DOM): which squares each token
// steps through between two snapshots, how long a transition plays, how a roll + move snapshot is
// split so the dice land before the token walks, and which callout the newest events deserve.
import { CARDS } from '../../../shared/games/typhu/cards'
import { TYPHU_JAIL, TYPHU_SQUARES, type TyphuEvent, type TyphuState } from '../../../shared/games/typhu/types'
import { newEvents, type CalloutTone } from '../ludo/announce'
import { money, squareName } from './model'

/** One displayed position on the way: `jump` flies straight there (sent to jail) instead of hopping. */
export interface Step {
  square: number
  jump: boolean
}

/** Hop duration per square; long walks (cards sending a token round the board) are compressed. */
export const STEP_MS = 190
const MAX_WALK_MS = 2400
/** Flight to jail. */
export const JUMP_MS = 650
/** Dice throw of each view: the 3D drop and bounces (Dice3D), the 2D CSS tumble (LudoStyles). */
export const DICE_3D_MS = 1050
export const DICE_2D_MS = 700
const SLACK_MS = 120

export function stepMs(steps: number): number {
  return steps <= 0 ? STEP_MS : Math.min(STEP_MS, MAX_WALK_MS / steps)
}

/** Squares from `from` to `to`, one at a time: forwards, or backwards for the "Lùi lại 3 ô" card. */
export function walkSquares(from: number, to: number, backwards = false): number[] {
  const dir = backwards ? -1 : 1
  const n = (dir * (to - from) + TYPHU_SQUARES) % TYPHU_SQUARES
  return Array.from({ length: n }, (_, i) => (from + dir * (i + 1) + TYPHU_SQUARES) % TYPHU_SQUARES)
}

/** Per player, the steps their token plays for the events in `events`. */
export function pathsFromEvents(events: readonly TyphuEvent[]): Record<string, Step[]> {
  const out: Record<string, Step[]> = {}
  // Every move is forwards except the one a "back" card makes right after it is drawn.
  let backCard = false
  for (const e of events) {
    if (e.type === 'card') {
      backCard = CARDS[e.deck][e.card]?.effect.t === 'back'
      continue
    }
    if (e.type === 'move') {
      ;(out[e.user] ??= []).push(...walkSquares(e.from, e.to, backCard).map((square) => ({ square, jump: false })))
    } else if (e.type === 'jail') {
      ;(out[e.user] ??= []).push({ square: TYPHU_JAIL, jump: true })
    }
    backCard = false
  }
  return out
}

export function pathsBetween(prev: TyphuState, next: TyphuState): Record<string, Step[]> {
  return pathsFromEvents(newEvents(prev.log, next.log))
}

/** Total time of one player's steps. */
export function pathMs(steps: readonly Step[]): number {
  const per = stepMs(steps.filter((s) => !s.jump).length)
  return steps.reduce((t, s) => t + (s.jump ? JUMP_MS : per), 0)
}

/** How long the transition prev -> next animates, in ms (0 = nothing to wait for). */
export function transitionMs(prev: TyphuState, next: TyphuState, o: { reduced: boolean; diceMs: number }): number {
  if (o.reduced) return 0
  const fresh = newEvents(prev.log, next.log)
  const dice = fresh.some((e) => e.type === 'roll') ? o.diceMs : 0
  const walk = Math.max(0, ...Object.values(pathsFromEvents(fresh)).map(pathMs))
  return dice + walk + (walk > 0 ? SLACK_MS : 0)
}

/**
 * Splits a snapshot holding a roll and the moves it caused into [dice stage, next], so the dice
 * settle before the token sets off. Other transitions stay [next].
 */
export function stagesFor(prev: TyphuState, next: TyphuState): TyphuState[] {
  const fresh = newEvents(prev.log, next.log)
  let r = -1
  for (let i = fresh.length - 1; i >= 0; i--) {
    if (fresh[i].type === 'roll') {
      r = i
      break
    }
  }
  if (r < 0 || !fresh.slice(r + 1).some((e) => e.type === 'move' || e.type === 'jail')) return [next]
  const roll = fresh[r] as Extract<TyphuEvent, { type: 'roll' }>
  const staged: TyphuState = {
    ...prev,
    dice: roll.dice,
    log: next.log.slice(0, next.log.length - fresh.length + r + 1),
    // Between the two real snapshots, so moveCount-keyed effects fire once per stage.
    moveCount: next.moveCount - 0.5,
  }
  return [staged, next]
}

/** Whether the newest events of `next` include a throw of the dice. */
export function rolledBetween(prev: TyphuState, next: TyphuState): boolean {
  return newEvents(prev.log, next.log).some((e) => e.type === 'roll')
}

export interface TyphuCallout {
  title: string
  detail: string
  tone: CalloutTone
  /** Player the callout is about (colours its badge). */
  user: string
}

/** The most notable callout among `events`, or null for plain rolls and moves. */
export function calloutFor(events: readonly TyphuEvent[], nameOf: (u: string) => string, me: string | null): TyphuCallout | null {
  const who = (u: string | null) => (u === null ? 'Ngân hàng' : u === me ? 'Bạn' : nameOf(u))
  const last = <T extends TyphuEvent['type']>(type: T) => [...events].reverse().find((e): e is Extract<TyphuEvent, { type: T }> => e.type === type)

  const bankrupt = last('bankrupt')
  if (bankrupt) return { title: 'Phá sản!', detail: `${who(bankrupt.user)} rời cuộc chơi`, tone: 'grey', user: bankrupt.user }
  const jail = last('jail')
  if (jail) return { title: 'Vào tù!', detail: jail.reason === 'doubles' ? `${who(jail.user)} đổ đôi 3 lần liên tiếp` : `${who(jail.user)} bị đưa vào tù`, tone: 'red', user: jail.user }
  const rent = last('rent')
  if (rent) return { title: `Trả ${money(rent.amount)}`, detail: `${who(rent.user)} trả tiền thuê ${squareName(rent.square)} cho ${who(rent.owner)}`, tone: 'red', user: rent.user }
  const won = last('won')
  if (won) return { title: 'Thắng đấu giá!', detail: `${who(won.user)} mua ${squareName(won.square)} giá ${money(won.amount)}`, tone: 'gold', user: won.user }
  const buy = last('buy')
  if (buy) return { title: 'Mua đất!', detail: `${who(buy.user)} mua ${squareName(buy.square)} giá ${money(buy.price)}`, tone: 'green', user: buy.user }
  const build = last('build')
  if (build) return { title: build.houses === 5 ? 'Xây khách sạn!' : 'Xây nhà!', detail: `${who(build.user)} xây ở ${squareName(build.square)}`, tone: 'green', user: build.user }
  const pot = last('pot')
  if (pot) return { title: `Trúng hũ ${money(pot.amount)}!`, detail: `${who(pot.user)} nhận hũ tiền Bãi đỗ xe`, tone: 'gold', user: pot.user }
  const traded = last('traded')
  if (traded) return { title: 'Trao đổi xong!', detail: `${who(traded.user)} đồng ý trao đổi với ${who(traded.to)}`, tone: 'gold', user: traded.user }
  const tax = last('tax')
  if (tax) return { title: `Nộp ${money(tax.amount)}`, detail: `${who(tax.user)} nộp ${squareName(tax.square)}`, tone: 'grey', user: tax.user }
  const salary = last('salary')
  if (salary) return { title: `+${money(salary.amount)}`, detail: `${who(salary.user)} qua Xuất phát`, tone: 'gold', user: salary.user }
  const roll = last('roll')
  if (roll && roll.dice[0] === roll.dice[1]) return { title: 'Đổ đôi!', detail: `${who(roll.user)} gieo được ${roll.dice[0]} + ${roll.dice[1]}`, tone: 'gold', user: roll.user }
  return null
}

/** Cash change per player between two snapshots (non-zero entries only). */
export function cashDeltas(prev: TyphuState, next: TyphuState): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of next.players) {
    const before = prev.players.find((q) => q.username === p.username)
    if (before && before.cash !== p.cash) out[p.username] = p.cash - before.cash
  }
  return out
}
