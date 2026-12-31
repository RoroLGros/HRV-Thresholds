// Raw ECG and accelerometer samples of one recording, on the recording's clock.
// Kept in full so that the breathing method can be checked and improved later.

import { ECG_HZ, type SensorFrame } from '../ble/pmd'

export interface StreamData {
  /** Per frame: arrival (ms from the start), strap clock (ms), number of values. */
  frames: [number, number, number][]
  values: Int16Array
}

export interface SensorData {
  id: string
  accHz: number
  ecg: StreamData
  acc: StreamData
}

/** Samples of one channel: times in seconds from the start of the recording. */
export interface Signal {
  t: number[]
  x: number[]
}

class Stream {
  frames: [number, number, number][] = []
  private buffer = new Int16Array(1 << 14)
  private n = 0

  add(at: number, f: SensorFrame) {
    if (this.n + f.values.length > this.buffer.length) {
      const bigger = new Int16Array(this.buffer.length * 2)
      bigger.set(this.buffer)
      this.buffer = bigger
    }
    this.buffer.set(f.values, this.n)
    this.n += f.values.length
    this.frames.push([at, f.sensorMs, f.values.length])
  }

  data = (): StreamData => ({ frames: [...this.frames], values: this.buffer.slice(0, this.n) })

  /** Only the frames received since `at` (ms). */
  since(at: number): StreamData {
    let k = this.frames.length
    let from = this.n
    while (k > 0 && this.frames[k - 1][0] >= at) from -= this.frames[--k][2]
    return { frames: this.frames.slice(k), values: this.buffer.slice(from, this.n) }
  }
}

export class SensorLog {
  readonly startedAt: number
  accHz = 50
  private ecg = new Stream()
  private acc = new Stream()

  constructor(startedAt: number) {
    this.startedAt = startedAt
  }

  add(f: SensorFrame, receivedAt: number, accHz: number) {
    if (receivedAt < this.startedAt) return
    this.accHz = accHz
    this[f.kind].add(receivedAt - this.startedAt, f)
  }

  get empty() {
    return this.ecg.frames.length === 0 && this.acc.frames.length === 0
  }

  data = (id: string): SensorData => ({ id, accHz: this.accHz, ecg: this.ecg.data(), acc: this.acc.data() })
  since = (at: number): SensorData => ({ id: '', accHz: this.accHz, ecg: this.ecg.since(at), acc: this.acc.since(at) })
}

/**
 * Time of every sample. Bluetooth delivers late but never early, so the strap clock is aligned
 * on the fastest delivery. A reconnection can restart that clock: each run is aligned apart.
 */
function sampleTimes(s: StreamData, hz: number, channels: number): number[] {
  const t: number[] = []
  let from = 0
  const flush = (to: number) => {
    let offset = Infinity
    for (let k = from; k < to; k++) offset = Math.min(offset, s.frames[k][0] - s.frames[k][1])
    for (let k = from; k < to; k++) {
      const n = s.frames[k][2] / channels
      const last = (s.frames[k][1] + offset) / 1000
      for (let i = 0; i < n; i++) t.push(last - (n - 1 - i) / hz)
    }
    from = to
  }
  for (let k = 1; k < s.frames.length; k++) {
    const jump = s.frames[k][1] - s.frames[k - 1][1] - (s.frames[k][0] - s.frames[k - 1][0])
    if (Math.abs(jump) > 10000) flush(k)
  }
  flush(s.frames.length)
  return t
}

export const ecgSignal = (d: SensorData): Signal => ({ t: sampleTimes(d.ecg, ECG_HZ, 1), x: Array.from(d.ecg.values) })

/** The three axes, averaged down to about `hz` samples per second (the average removes faster shaking). */
export function accSignals(d: SensorData, hz: number): Signal[] {
  const times = sampleTimes(d.acc, d.accHz, 3)
  const group = Math.max(1, Math.round(d.accHz / hz))
  return [0, 1, 2].map((axis) => {
    const out: Signal = { t: [], x: [] }
    for (let i = 0; i + group <= times.length; i += group) {
      if (times[i + group - 1] - times[i] > (2 * group) / d.accHz) continue // gap inside the group
      let x = 0
      for (let j = i; j < i + group; j++) x += d.acc.values[3 * j + axis]
      out.t.push((times[i] + times[i + group - 1]) / 2)
      out.x.push(x / group)
    }
    return out
  })
}
