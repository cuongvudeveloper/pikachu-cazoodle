// Room plumbing: the one-shot match entry and the single-flight progress sender.
import type { EnterResponse } from '../../../shared/api'
import { api } from '../../lib/api'

const entries = new Map<number, Promise<EnterResponse>>()

/**
 * Enters a client-authoritative room exactly once per page load. The server hands out the boards
 * only to the first entry (a second one after a few seconds eliminates the player), so React
 * StrictMode's double mount, or any remount, must reuse the first answer.
 */
export function enterOnce(roomId: number): Promise<EnterResponse> {
  let p = entries.get(roomId)
  if (!p) {
    p = api.enter(roomId)
    entries.set(roomId, p)
    p.catch(() => {
      if (entries.get(roomId) === p) entries.delete(roomId)
    })
  }
  return p
}

/** Test helper: forget cached entries. */
export function resetEntries(): void {
  entries.clear()
}

/**
 * At most one request in flight. A request made meanwhile only sets a flag, and the payload is
 * built when it finally goes out, so it carries the newest state (legacy syncInFlight/pendingSync).
 */
export class ProgressSender {
  private inflight = false
  private pending = false
  private halted = false
  private waiters: Array<() => void> = []

  constructor(private readonly send: () => Promise<void>) {}

  request(): void {
    if (this.halted) return
    if (this.inflight) {
      this.pending = true
      return
    }
    void this.run()
  }

  /** Rejects new requests (match over). A request in flight or already queued still goes out. */
  halt(): void {
    this.halted = true
  }

  /** Resolves when nothing is in flight or queued. */
  drain(): Promise<void> {
    if (!this.inflight && !this.pending) return Promise.resolve()
    return new Promise((resolve) => this.waiters.push(resolve))
  }

  private async run(): Promise<void> {
    this.inflight = true
    try {
      await this.send()
    } catch {
      // A failed heartbeat is retried by the next one.
    } finally {
      this.inflight = false
      if (this.pending) {
        this.pending = false
        void this.run()
      } else {
        this.pending = false
        const waiters = this.waiters
        this.waiters = []
        waiters.forEach((w) => w())
      }
    }
  }
}
