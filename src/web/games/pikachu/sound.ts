// Sound effects. Same cue names, files and fallbacks as the original client; the player is a
// lazily created singleton so importing this module never touches the DOM.
import type { SoundCue } from '../../../shared/games/pikachu/game'
import { loadSoundOn, saveSoundOn } from './storage'

export type Cue = SoundCue | 'warn5' | 'warn1'

const BASE = '/games/pikachu/sound/'
const FILES = ['sound1', 'sound2', 'sound4', 'sound5', 'warn5', 'warn1'] as const

/** First existing file of each list wins; later names are fallbacks. */
const SOUND_MAP: Record<Cue, readonly string[]> = {
  select: ['sound2'],
  match: ['sound5', 'sound2'],
  wrong: ['sound1'],
  start: ['sound4'],
  lose: ['sound1'],
  warn5: ['warn5', 'sound4'],
  warn1: ['warn1', 'sound1'],
}

interface Clip {
  el: HTMLAudioElement
  bad: boolean
}

export class SoundPlayer {
  private clips = new Map<string, Clip>()
  private unlocked = false
  private on: boolean | null = null
  private listeners = new Set<() => void>()

  /** Creates the audio elements (idempotent). */
  prepare(): void {
    if (this.clips.size > 0 || typeof Audio === 'undefined') return
    for (const name of FILES) {
      const clip: Clip = { el: new Audio(`${BASE}${name}.mp3`), bad: false }
      clip.el.preload = 'auto'
      clip.el.addEventListener('error', () => {
        clip.bad = true
      })
      this.clips.set(name, clip)
    }
  }

  get enabled(): boolean {
    if (this.on === null) this.on = loadSoundOn()
    return this.on
  }

  setEnabled(value: boolean): void {
    this.on = value
    saveSoundOn(value)
    this.listeners.forEach((l) => l())
    if (value) this.play('select')
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): boolean => this.enabled

  play(cue: Cue): void {
    if (!this.enabled) return
    this.prepare()
    for (const name of SOUND_MAP[cue]) {
      const clip = this.clips.get(name)
      if (!clip || clip.bad) continue
      try {
        clip.el.currentTime = 0
        const p = clip.el.play() as Promise<void> | undefined
        p?.catch(() => undefined)
      } catch {
        // Autoplay restrictions: ignore.
      }
      return
    }
  }

  /** iOS / Safari only allow playback after a user gesture: prime every clip on the first one. */
  unlock(): void {
    if (this.unlocked) return
    this.unlocked = true
    this.prepare()
    for (const clip of this.clips.values()) {
      if (clip.bad) continue
      try {
        const p = clip.el.play() as Promise<void> | undefined
        p?.then(() => {
          clip.el.pause()
          clip.el.currentTime = 0
        }).catch(() => undefined)
      } catch {
        // ignore
      }
    }
  }
}

export const sound = new SoundPlayer()
