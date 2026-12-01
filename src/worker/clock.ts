/** Single source of "now" (epoch ms) so tests can freeze/advance time with fake timers. */
export function now(): number {
  return Date.now()
}
