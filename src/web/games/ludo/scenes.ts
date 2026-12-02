// Backdrop themes of the Ludo table (the room's cosmetic `scene` setting). Kept free of three.js so
// the match page and the waiting-room preview fallback can use it without loading the 3D chunk.

export const SCENE_THEMES = ['room', 'sea', 'cosmos', 'ubermensch', 'space', 'snow'] as const
export type SceneTheme = (typeof SCENE_THEMES)[number]

/** Normalises a stored setting value; anything unknown falls back to the wooden room. */
export function sceneTheme(value: unknown): SceneTheme {
  if (value === 'concert') return 'ubermensch' // the single concert stage before it split into two shows
  return (SCENE_THEMES as ReadonlyArray<unknown>).includes(value) ? (value as SceneTheme) : 'room'
}

/** CSS background of the match page (behind the 2D board and around the 3D canvas). */
export const SCENE_PAGE_BG: Record<SceneTheme, string> = {
  room: 'radial-gradient(ellipse at 50% 30%, #5a1620 0%, #17060a 75%)',
  sea: 'radial-gradient(ellipse at 50% 30%, #2a86b4 0%, #062536 75%)',
  cosmos: 'radial-gradient(ellipse at 50% 20%, #23307a 0%, #070b26 55%, #020309 85%)',
  ubermensch: 'radial-gradient(ellipse at 50% 20%, #6e0a12 0%, #1d0306 55%, #070102 85%)',
  space: 'radial-gradient(ellipse at 50% 30%, #1b2550 0%, #060818 60%, #010205 90%)',
  snow: 'radial-gradient(ellipse at 50% 30%, #6f8fb0 0%, #24384f 70%, #101a26 95%)',
}
