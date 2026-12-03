// Backdrop themes of the Ludo table (the room's cosmetic `scene` setting). Kept free of three.js so
// the match page and the waiting-room preview fallback can use it without loading the 3D chunk.

export const SCENE_THEMES = ['room', 'sea', 'cosmos', 'ubermensch', 'blackpink', 'space', 'snow', 'sakura', 'desert', 'prison', 'hospital', 'haunted', 'tet', 'noel', 'trungthu', 'quockhanh', 'hungvuong', 'phunu', 'nhagiao'] as const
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
  blackpink: 'radial-gradient(ellipse at 50% 20%, #6e0a3c 0%, #1d0310 55%, #070104 85%)',
  sakura: 'radial-gradient(ellipse at 50% 30%, #f6c6d8 0%, #9b6f86 65%, #3c2733 95%)',
  desert: 'radial-gradient(ellipse at 50% 30%, #f2a65a 0%, #8a3f25 65%, #2e120a 95%)',
  prison: 'radial-gradient(ellipse at 50% 30%, #4a524c 0%, #1a1f1c 65%, #070908 95%)',
  hospital: 'radial-gradient(ellipse at 50% 30%, #bfded5 0%, #5c7d75 70%, #2b3c38 95%)',
  haunted: 'radial-gradient(ellipse at 50% 30%, #2e2440 0%, #0d0915 65%, #030205 95%)',
  tet: 'radial-gradient(ellipse at 50% 25%, #8a1a1a 0%, #3a0708 60%, #120203 92%)',
  noel: 'radial-gradient(ellipse at 50% 30%, #2f5a8a 0%, #12243f 65%, #060c18 95%)',
  trungthu: 'radial-gradient(ellipse at 50% 20%, #2b3a78 0%, #0e1436 60%, #04061a 92%)',
  quockhanh: 'radial-gradient(ellipse at 50% 25%, #a8141c 0%, #4a0609 60%, #160203 92%)',
  hungvuong: 'radial-gradient(ellipse at 50% 30%, #c99a4a 0%, #6b4a1f 65%, #26180a 95%)',
  phunu: 'radial-gradient(ellipse at 50% 30%, #ffc2d6 0%, #b05a80 65%, #461a30 95%)',
  nhagiao: 'radial-gradient(ellipse at 50% 30%, #f6e2b0 0%, #8a7a4f 65%, #2e2818 95%)',
}
