// Synthesized WebAudio beeps (no asset files) with a persisted mute toggle.
import { useCallback, useSyncExternalStore } from 'react'

const KEY = 'ludo:muted'
const listeners = new Set<() => void>()

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

let muted = typeof window === 'undefined' ? false : readMuted()

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function setMuted(value: boolean): void {
  muted = value
  try {
    window.localStorage.setItem(KEY, value ? '1' : '0')
  } catch {
    // Storage may be unavailable (private mode); the toggle still works for this session.
  }
  listeners.forEach((l) => l())
}

export function useMuted(): [boolean, () => void] {
  const value = useSyncExternalStore(subscribe, () => muted, () => false)
  const toggle = useCallback(() => setMuted(!muted), [])
  return [value, toggle]
}

export type Sfx = 'roll' | 'move' | 'capture' | 'finish' | 'turn' | 'kick' | 'whoosh'

type Note = { freq: number; at: number; dur: number; type?: OscillatorType; gain?: number }

const SCORES: Record<Exclude<Sfx, 'kick' | 'whoosh'>, Note[]> = {
  roll: [
    { freq: 220, at: 0, dur: 0.05, type: 'square', gain: 0.05 },
    { freq: 300, at: 0.07, dur: 0.05, type: 'square', gain: 0.05 },
    { freq: 260, at: 0.14, dur: 0.05, type: 'square', gain: 0.05 },
    { freq: 420, at: 0.21, dur: 0.08, type: 'square', gain: 0.06 },
  ],
  move: [{ freq: 520, at: 0, dur: 0.07, type: 'triangle', gain: 0.08 }],
  capture: [
    { freq: 330, at: 0, dur: 0.1, type: 'sawtooth', gain: 0.07 },
    { freq: 180, at: 0.09, dur: 0.18, type: 'sawtooth', gain: 0.07 },
  ],
  finish: [
    { freq: 523, at: 0, dur: 0.1, type: 'triangle', gain: 0.09 },
    { freq: 659, at: 0.1, dur: 0.1, type: 'triangle', gain: 0.09 },
    { freq: 784, at: 0.2, dur: 0.22, type: 'triangle', gain: 0.09 },
  ],
  turn: [
    { freq: 660, at: 0, dur: 0.08, type: 'sine', gain: 0.08 },
    { freq: 880, at: 0.1, dur: 0.1, type: 'sine', gain: 0.08 },
  ],
}

let ctx: AudioContext | null = null

function noiseBuffer(c: AudioContext, seconds: number): AudioBuffer {
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * seconds)), c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buf
}

/** "Bốp": a falling sine thump plus a short noise click. */
function playKick(c: AudioContext, t0: number): void {
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(190, t0)
  osc.frequency.exponentialRampToValueAtTime(48, t0 + 0.16)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22)
  osc.connect(g).connect(c.destination)
  osc.start(t0)
  osc.stop(t0 + 0.25)
  const src = c.createBufferSource()
  src.buffer = noiseBuffer(c, 0.08)
  const hp = c.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 1400
  const ng = c.createGain()
  ng.gain.setValueAtTime(0.28, t0)
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07)
  src.connect(hp).connect(ng).connect(c.destination)
  src.start(t0)
}

/** Airy sweep for the flight of the kicked horse. */
function playWhoosh(c: AudioContext, t0: number): void {
  const src = c.createBufferSource()
  src.buffer = noiseBuffer(c, 0.6)
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 1.2
  bp.frequency.setValueAtTime(350, t0)
  bp.frequency.exponentialRampToValueAtTime(1900, t0 + 0.5)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.25)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55)
  src.connect(bp).connect(g).connect(c.destination)
  src.start(t0)
}

/** Play a short synthesized cue; silent when muted or when WebAudio is unavailable. */
export function playSfx(kind: Sfx): void {
  if (muted || typeof window === 'undefined') return
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return
  try {
    ctx ??= new Ctor()
    if (ctx.state === 'suspended') void ctx.resume()
    const start = ctx.currentTime
    if (kind === 'kick' || kind === 'whoosh') {
      if (kind === 'kick') playKick(ctx, start)
      else playWhoosh(ctx, start)
      return
    }
    for (const note of SCORES[kind]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = note.type ?? 'sine'
      osc.frequency.value = note.freq
      const t0 = start + note.at
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(note.gain ?? 0.07, t0 + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.dur)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + note.dur + 0.02)
    }
  } catch {
    // Autoplay policy or a missing device: sound is optional.
  }
}
