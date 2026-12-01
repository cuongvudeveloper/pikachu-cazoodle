// Level timer bar colours: one hue that moves red (empty) -> amber (half) -> green (full).

const T_STOPS: ReadonlyArray<readonly [number, number, number]> = [
  [255, 90, 90],
  [255, 212, 38],
  [61, 220, 151],
]

/** `fraction` in [0, 1] (1 = full bar) -> `rgb(r,g,b)`. */
export function timeColor(fraction: number): string {
  const p = Math.min(1, Math.max(0, fraction))
  const seg = p < 0.5 ? 0 : 1
  const t = p < 0.5 ? p / 0.5 : (p - 0.5) / 0.5
  const a = T_STOPS[seg]
  const b = T_STOPS[seg + 1]
  const c = (k: number) => Math.round(a[k] + (b[k] - a[k]) * t)
  return `rgb(${c(0)},${c(1)},${c(2)})`
}

/** The colour only changes in 2% steps so the style is not rewritten on every tick. */
export const COLOR_STEPS = 50

/** Seconds -> "m:ss" (the original tooltip format). */
export function minSec(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
