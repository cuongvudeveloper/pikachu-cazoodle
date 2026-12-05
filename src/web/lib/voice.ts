// Room voice chat: a full WebRTC mesh (audio only). The Worker relays each SDP offer/answer once
// through D1 (POST /voice/sync); audio flows browser to browser, or through the TURN relay the
// Worker hands out (GET /voice/ice) when the networks block a direct path. ICE candidates are not
// trickled: each side waits for gathering to finish and sends one complete description.
import { useCallback, useEffect, useRef, useState } from 'react'
import { VOICE_SDP_MAX, VOICE_SIGNALS_PER_SYNC, type VoiceOutgoingSignal, type VoiceParticipant, type VoiceSyncResponse } from '../../shared/api'
import { api } from './api'
import { ApiRequestError, isErrorCode } from './errors'

/** Used when the ICE request fails: public STUN only, so peers behind strict NATs may not connect. */
const FALLBACK_ICE: RTCIceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }]
/** Sync cadence while negotiating, once settled, and in a hidden tab (all well under the server's 20 s staleness). */
const FAST_MS = 1000
const SLOW_MS = 3000
const HIDDEN_MS = 4000
const MAX_BACKOFF_MS = 8000
/** Longest wait for ICE gathering before sending what was gathered. */
const ICE_WAIT_MS = 3500
/** A peer that has not been connected for this long is renegotiated (by its offerer). */
const RECONNECT_MS = 20_000

export type VoiceEndReason = 'not_member' | 'room_finished' | 'not_found' | 'voice_quota_exceeded'

/**
 * Why a link to a peer is not up, kept across rebuilds until it connects:
 * - no_answer: the offer/answer exchange never completed (signalling problem);
 * - blocked: both descriptions were exchanged but no network path was found (NAT/firewall, needs TURN).
 */
export type VoicePeerIssue = 'no_answer' | 'blocked'

export interface VoiceSnapshot {
  participants: VoiceParticipant[]
  micOn: boolean
  /** The microphone could not be opened (denied or missing): listening still works. */
  micBlocked: boolean
  /** Peers whose audio connection is up. */
  connected: ReadonlySet<number>
  /** Diagnosis for peers whose last attempt failed. */
  issues: ReadonlyMap<number, VoicePeerIssue>
  /** false once ICE gathering found no public (STUN) address for this device: its network blocks STUN. */
  stunOk: boolean | null
}

interface Peer {
  userId: number
  /** The peer's joinedAt this connection belongs to. */
  session: number
  role: 'offerer' | 'answerer'
  pc: RTCPeerConnection
  sender: RTCRtpSender | null
  audio: HTMLAudioElement
  /** When the connection last stopped being connected (creation counts); null while connected. */
  downSince: number | null
  /** ICE ufrag of the offer this connection sent (offerer) or answered (answerer). */
  offerRef: string | null
}

/** The ICE username fragment of a description: identifies one offer/answer exchange. */
function iceUfrag(sdp: string | undefined): string | null {
  return sdp ? (/^a=ice-ufrag:(\S+)/m.exec(sdp)?.[1] ?? null) : null
}

function waitForIce(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange', onChange)
      resolve()
    }
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') done()
    }
    const timer = setTimeout(done, ICE_WAIT_MS)
    pc.addEventListener('icegatheringstatechange', onChange)
  })
}

export class VoiceSession {
  private stream: MediaStream | null = null
  private micOn = false
  private micBlocked = false
  private readonly peers = new Map<number, Peer>()
  private readonly issues = new Map<number, VoicePeerIssue>()
  private stunOk: boolean | null = null
  private iceServers: RTCIceServer[] = FALLBACK_ICE
  private outbox: VoiceOutgoingSignal[] = []
  private after = 0
  private participants: VoiceParticipant[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  private inFlight = false
  private again = false
  private failures = 0
  private stopped = false
  /** Next sync is this session's first: ask the server for a new joinedAt. */
  private fresh = true
  /** Own joinedAt as last reported: a change means the server saw us as gone, so every link is rebuilt. */
  private myJoinedAt: number | null = null

  constructor(
    private readonly roomId: number,
    private readonly myId: number,
    private readonly muted: ReadonlySet<number>,
    private readonly onChange: () => void,
    private readonly onEnd: (reason: VoiceEndReason) => void,
  ) {}

  /** Opens the microphone (listen-only when refused) and starts syncing. */
  async start(): Promise<void> {
    const [, ice] = await Promise.all([this.openMic(), this.loadIce()])
    if (this.stopped) return
    if (ice === 'voice_quota_exceeded') {
      this.stop(false)
      this.onEnd(ice)
      return
    }
    this.micOn = this.stream !== null
    window.addEventListener('pagehide', this.onPageHide)
    this.kick()
  }

  stop(sendLeave = true): void {
    if (this.stopped) return
    this.stopped = true
    clearTimeout(this.timer)
    window.removeEventListener('pagehide', this.onPageHide)
    for (const id of [...this.peers.keys()]) this.closePeer(id)
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    if (sendLeave) api.voiceLeaveBeacon(this.roomId)
  }

  snapshot(): VoiceSnapshot {
    const connected = new Set<number>()
    for (const p of this.peers.values()) if (p.downSince === null) connected.add(p.userId)
    // The server echoes the mic state one sync later: show the local choice at once.
    const participants = this.participants.map((p) => (p.userId === this.myId ? { ...p, micOn: this.micOn } : p))
    return { participants, micOn: this.micOn, micBlocked: this.micBlocked, connected, issues: new Map(this.issues), stunOk: this.stunOk }
  }

  async setMic(on: boolean): Promise<void> {
    if (on && !this.stream) {
      await this.openMic()
      if (!this.stream) {
        this.onChange()
        return
      }
    }
    this.micOn = on
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = on))
    this.onChange()
    this.kick()
  }

  /** Applies the shared muted set to the peers' audio (local only: the others are not told). */
  applyMuted(): void {
    for (const p of this.peers.values()) p.audio.muted = this.muted.has(p.userId)
  }

  private readonly onPageHide = () => api.voiceLeaveBeacon(this.roomId)

  /** Loads the ICE servers; answers 'voice_quota_exceeded' when voice is off for the month. */
  private async loadIce(): Promise<'voice_quota_exceeded' | null> {
    try {
      const res = await api.voiceIce(this.roomId)
      if (res.iceServers.length > 0) this.iceServers = res.iceServers
      if (!res.relay) console.warn('[voice] no TURN relay configured: peers behind strict NATs cannot connect')
    } catch (err) {
      if (isErrorCode(err, 'voice_quota_exceeded')) return 'voice_quota_exceeded'
      // Keep public STUN; the first sync reports a lost membership.
    }
    return null
  }

  private async openMic(): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      if (this.stopped) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      this.micBlocked = false
      const track = stream.getAudioTracks()[0] ?? null
      for (const p of this.peers.values()) void p.sender?.replaceTrack(track).catch(() => undefined)
    } catch {
      this.micBlocked = true
    }
  }

  private kick(): void {
    if (this.stopped) return
    if (this.inFlight) {
      this.again = true
      return
    }
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.tick(), 0)
  }

  private schedule(): void {
    if (this.stopped) return
    clearTimeout(this.timer)
    let delay: number
    if (this.failures > 0) delay = Math.min(MAX_BACKOFF_MS, FAST_MS * 2 ** this.failures)
    else if (this.again || this.outbox.length > 0) delay = 0
    else if ([...this.peers.values()].some((p) => p.downSince !== null)) delay = FAST_MS
    else delay = document.hidden ? HIDDEN_MS : SLOW_MS
    this.again = false
    this.timer = setTimeout(() => void this.tick(), delay)
  }

  private async tick(): Promise<void> {
    if (this.stopped || this.inFlight) return
    this.inFlight = true
    const signals = this.outbox.splice(0, VOICE_SIGNALS_PER_SYNC)
    try {
      const res = await api.voiceSync(this.roomId, { micOn: this.micOn, fresh: this.fresh || undefined, after: this.after, signals })
      if (this.stopped) return
      this.fresh = false
      this.failures = 0
      this.handle(res)
      this.onChange()
    } catch (err) {
      if (this.stopped) return
      if (isErrorCode(err, 'not_member', 'room_finished', 'not_found', 'voice_quota_exceeded')) {
        const reason: VoiceEndReason = isErrorCode(err, 'voice_quota_exceeded')
          ? 'voice_quota_exceeded'
          : isErrorCode(err, 'room_finished')
            ? 'room_finished'
            : isErrorCode(err, 'not_found')
              ? 'not_found'
              : 'not_member'
        this.stop(false)
        this.onEnd(reason)
        return
      }
      // Retry the signals only when the server never handled them; a refused batch would fail forever.
      if (!(err instanceof ApiRequestError) || err.status >= 500) this.outbox.unshift(...signals)
      this.failures++
    } finally {
      this.inFlight = false
      this.schedule()
    }
  }

  private handle(res: VoiceSyncResponse): void {
    this.participants = res.participants
    const mine = res.participants.find((p) => p.userId === this.myId)?.joinedAt ?? null
    if (mine !== null && this.myJoinedAt !== null && mine !== this.myJoinedAt) {
      for (const id of [...this.peers.keys()]) this.closePeer(id)
    }
    if (mine !== null) this.myJoinedAt = mine
    const others = new Map(res.participants.filter((p) => p.userId !== this.myId).map((p) => [p.userId, p]))

    // Gone, or back with a new session: that connection is dead.
    for (const peer of [...this.peers.values()]) {
      const p = others.get(peer.userId)
      if (!p || p.joinedAt !== peer.session) this.closePeer(peer.userId)
    }
    for (const id of [...this.issues.keys()]) if (!others.has(id)) this.issues.delete(id)

    for (const s of res.signals) {
      this.after = Math.max(this.after, s.id)
      const from = others.get(s.from)
      if (!from) continue
      const peer = this.peers.get(s.from)
      if (s.kind === 'offer') {
        // A redelivered offer (lost sync response) must not tear down the link it already built.
        if (peer?.role === 'answerer' && peer.offerRef !== null && peer.offerRef === s.ref) continue
        void this.answer(from, s.sdp, s.ref)
      } else {
        // Only the answer to the offer this connection actually sent (not one to an earlier, replaced offer).
        if (peer?.role === 'offerer' && peer.pc.signalingState === 'have-local-offer' && peer.offerRef === s.ref) {
          peer.pc.setRemoteDescription({ type: 'answer', sdp: s.sdp }).catch(() => this.closePeer(s.from))
        }
      }
    }

    // The lower user id offers; the other side only answers (no glare).
    const now = Date.now()
    for (const p of others.values()) {
      const peer = this.peers.get(p.userId)
      const stuck = peer !== undefined && (peer.pc.connectionState === 'failed' || (peer.downSince !== null && now - peer.downSince > RECONNECT_MS))
      if (this.myId < p.userId) {
        if (stuck) this.giveUp(peer)
        if (!peer || stuck) void this.offer(p)
      } else if (peer && peer.pc.connectionState === 'failed') {
        this.giveUp(peer) // its offerer sends a fresh offer
      }
    }
  }

  private createPeer(p: VoiceParticipant, role: Peer['role']): Peer {
    this.closePeer(p.userId)
    const pc = new RTCPeerConnection({ iceServers: this.iceServers })
    const audio = document.createElement('audio')
    audio.autoplay = true
    audio.hidden = true
    audio.muted = this.muted.has(p.userId)
    document.body.appendChild(audio)
    const peer: Peer = { userId: p.userId, session: p.joinedAt, role, pc, sender: null, audio, downSince: Date.now(), offerRef: null }
    pc.ontrack = (e) => {
      audio.srcObject = e.streams[0] ?? new MediaStream([e.track])
      void audio.play().catch(() => undefined)
    }
    pc.onicecandidate = (e) => {
      const type = e.candidate?.type
      if (type === 'srflx' || type === 'relay') this.stunOk = true
    }
    pc.onicegatheringstatechange = () => {
      if (pc.iceGatheringState === 'complete' && this.stunOk === null) {
        this.stunOk = false
        console.warn('[voice] no public (STUN) address gathered: this network blocks STUN, direct links will likely fail')
        this.onChange()
      }
    }
    pc.onconnectionstatechange = () => {
      if (this.peers.get(p.userId) !== peer) return
      if (pc.connectionState === 'connected') {
        peer.downSince = null
        this.issues.delete(p.userId)
      } else if (peer.downSince === null) peer.downSince = Date.now()
      if (pc.connectionState === 'failed') this.diagnose(peer)
      this.onChange()
      if (pc.connectionState === 'failed') this.kick()
    }
    this.peers.set(p.userId, peer)
    return peer
  }

  private attachMic(peer: Peer, transceiver: RTCRtpTransceiver): void {
    transceiver.direction = 'sendrecv'
    peer.sender = transceiver.sender
    const track = this.stream?.getAudioTracks()[0]
    if (track) void transceiver.sender.replaceTrack(track).catch(() => undefined)
  }

  private async offer(p: VoiceParticipant): Promise<void> {
    const peer = this.createPeer(p, 'offerer')
    try {
      this.attachMic(peer, peer.pc.addTransceiver('audio', { direction: 'sendrecv' }))
      await peer.pc.setLocalDescription(await peer.pc.createOffer())
      peer.offerRef = iceUfrag(peer.pc.localDescription?.sdp) ?? ''
      await waitForIce(peer.pc)
      this.queue(peer, 'offer')
    } catch {
      if (this.peers.get(p.userId) === peer) this.closePeer(p.userId)
    }
  }

  private async answer(p: VoiceParticipant, sdp: string, ref: string): Promise<void> {
    const peer = this.createPeer(p, 'answerer')
    peer.offerRef = ref
    try {
      await peer.pc.setRemoteDescription({ type: 'offer', sdp })
      const transceiver = peer.pc.getTransceivers()[0]
      if (transceiver) this.attachMic(peer, transceiver)
      await peer.pc.setLocalDescription(await peer.pc.createAnswer())
      await waitForIce(peer.pc)
      this.queue(peer, 'answer')
    } catch {
      if (this.peers.get(p.userId) === peer) this.closePeer(p.userId)
    }
  }

  private queue(peer: Peer, kind: VoiceOutgoingSignal['kind']): void {
    if (this.stopped || this.peers.get(peer.userId) !== peer) return
    const sdp = peer.pc.localDescription?.sdp
    if (!sdp || sdp.length > VOICE_SDP_MAX) return
    this.outbox.push({ to: peer.userId, kind, sdp, ref: peer.offerRef ?? '' })
    this.kick()
  }

  /** Records why the link to this peer is not up (shown until it connects). */
  private diagnose(peer: Peer): void {
    const exchanged = peer.pc.signalingState === 'stable' && peer.pc.remoteDescription !== null
    const issue: VoicePeerIssue = exchanged ? 'blocked' : 'no_answer'
    if (this.issues.get(peer.userId) !== issue) {
      const remoteSdp = peer.pc.remoteDescription?.sdp ?? ''
      console.warn('[voice] link to user', peer.userId, 'not up:', issue, {
        role: peer.role,
        signalingState: peer.pc.signalingState,
        iceConnectionState: peer.pc.iceConnectionState,
        localStun: this.stunOk,
        remoteCandidates: [...new Set([...remoteSdp.matchAll(/ typ (\w+)/g)].map((m) => m[1]))],
      })
    }
    this.issues.set(peer.userId, issue)
  }

  /** Closes a link that is stuck or failed, keeping its diagnosis. */
  private giveUp(peer: Peer | undefined): void {
    if (!peer) return
    this.diagnose(peer)
    this.closePeer(peer.userId)
    this.onChange()
  }

  private closePeer(userId: number): void {
    const peer = this.peers.get(userId)
    if (!peer) return
    this.peers.delete(userId)
    peer.pc.ontrack = null
    peer.pc.onconnectionstatechange = null
    peer.pc.onicecandidate = null
    peer.pc.onicegatheringstatechange = null
    peer.pc.close()
    peer.audio.srcObject = null
    peer.audio.remove()
  }
}

export interface VoiceControls extends VoiceSnapshot {
  /** WebRTC and getUserMedia exist in this browser. */
  supported: boolean
  joined: boolean
  joining: boolean
  /** Peers muted on this device (kept across rejoins while the room page is open). */
  mutedPeers: ReadonlySet<number>
  join: () => Promise<void>
  leave: () => void
  toggleMic: () => void
  togglePeer: (userId: number) => void
}

const EMPTY: VoiceSnapshot = { participants: [], micOn: false, micBlocked: false, connected: new Set(), issues: new Map(), stunOk: null }

/**
 * Voice for one room page. `enabled` is false for visitors and once the room is finished: an open
 * session is then closed. The session outlives the room's views (waiting, playing), so callers keep
 * this hook at the page level.
 */
export function useVoice(roomId: number, myId: number | null, enabled: boolean, onEnd?: (reason: VoiceEndReason) => void): VoiceControls {
  const supported = typeof window !== 'undefined' && typeof RTCPeerConnection !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  const session = useRef<VoiceSession | null>(null)
  const muted = useRef(new Set<number>())
  const onEndRef = useRef(onEnd)
  useEffect(() => {
    onEndRef.current = onEnd
  })
  const [snap, setSnap] = useState<VoiceSnapshot>(EMPTY)
  const [joined, setJoined] = useState(false)
  const [joining, setJoining] = useState(false)
  const [mutedPeers, setMutedPeers] = useState<ReadonlySet<number>>(new Set())

  const leave = useCallback(() => {
    session.current?.stop()
    session.current = null
    setJoined(false)
    setSnap(EMPTY)
  }, [])

  const join = useCallback(async () => {
    if (!supported || myId === null || session.current) return
    setJoining(true)
    const s: VoiceSession = new VoiceSession(
      roomId,
      myId,
      muted.current,
      () => {
        if (session.current === s) setSnap(s.snapshot())
      },
      (reason) => {
        if (session.current !== s) return
        session.current = null
        setJoined(false)
        setSnap(EMPTY)
        onEndRef.current?.(reason)
      },
    )
    session.current = s
    try {
      await s.start()
    } finally {
      setJoining(false)
    }
    if (session.current === s) {
      setJoined(true)
      setSnap(s.snapshot())
    }
  }, [roomId, myId, supported])

  const toggleMic = useCallback(() => {
    const s = session.current
    if (s) void s.setMic(!s.snapshot().micOn)
  }, [])

  const togglePeer = useCallback((userId: number) => {
    const set = muted.current
    if (set.has(userId)) set.delete(userId)
    else set.add(userId)
    session.current?.applyMuted()
    setMutedPeers(new Set(set))
  }, [])

  // Lost access (left, kicked, room over) or the page goes away: close the session.
  useEffect(() => {
    if (!enabled) leave()
  }, [enabled, leave])
  useEffect(() => () => session.current?.stop(), [])

  return { ...snap, supported, joined, joining, mutedPeers, join, leave, toggleMic, togglePeer }
}
