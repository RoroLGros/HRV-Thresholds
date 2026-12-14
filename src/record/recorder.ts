// Recording session: collects the packets coming from the strap.
// The first 8 s after the strap connects are ignored: contact is still settling
// (CardioTrace uses the same 8 s default).

import { timeBeats, type Packet, type TimedBeats } from './timing'

export const SETTLE_MS = 8000

export class Recorder {
  readonly packets: Packet[] = []
  /** Wall-clock time (Date.now()) when data starts being kept. */
  readonly startedAt: number
  private cache: { n: number; timed: TimedBeats } | null = null

  /** @param connectedAt when the strap connected (ms), to skip its settling period. */
  constructor(now: number, connectedAt: number | null) {
    this.startedAt = Math.max(now, (connectedAt ?? now) + SETTLE_MS)
  }

  /** Still in the settling period? */
  settling(now: number): boolean {
    return now < this.startedAt
  }

  add(rr: number[], receivedAt: number) {
    if (receivedAt < this.startedAt || rr.length === 0) return
    this.packets.push({ rr: [...rr], at: receivedAt - this.startedAt })
  }

  /** Timed beats + detected gaps (recomputed only when new packets arrived). */
  timed(): TimedBeats {
    if (!this.cache || this.cache.n !== this.packets.length) {
      this.cache = { n: this.packets.length, timed: timeBeats(this.packets) }
    }
    return this.cache.timed
  }
}
