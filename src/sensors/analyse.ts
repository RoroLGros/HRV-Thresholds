// From raw sensor data to a breathing curve, and to a second opinion on HRVT2.

import type { Beat, WindowResult } from '../core'
import { beatHeights, RESP_WINDOW_SEC, respirationAt, type Respiration, type RespirationInput } from './respiration'
import { accSignals, ecgSignal, type SensorData } from './sensorLog'

export const respirationInput = (d: SensorData, beats: readonly Beat[]): RespirationInput => ({
  slow: accSignals(d, 10),
  fast: accSignals(d, 25),
  beatHeights: beatHeights(ecgSignal(d)),
  beats,
})

/** One value every `stepSec`, each on the 30 s around it. */
export function respirationSeries(d: SensorData, beats: readonly Beat[], stepSec = 10): Respiration[] {
  const last = beats[beats.length - 1]?.t ?? 0
  const input = respirationInput(d, beats)
  const out: Respiration[] = []
  for (let end = RESP_WINDOW_SEC; end <= last; end += stepSec) out.push(respirationAt(input, end))
  return out
}

/** Solves the least-squares polynomial of a given degree on x in [-1, 1]. */
function polyfit(x: readonly number[], y: readonly number[], degree: number): number[] {
  const n = degree + 1
  const A = Array.from({ length: n }, (_, r) => [
    ...Array.from({ length: n }, (_, c) => x.reduce((s, v) => s + v ** (r + c), 0)),
    x.reduce((s, v, i) => s + v ** r * y[i], 0),
  ])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    ;[A[c], A[p]] = [A[p], A[c]]
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = A[r][c] / A[c][c]
      for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]
    }
  }
  return A.map((row, i) => row[n] / row[i])
}

export type BreathingIssue = 'fewData' | 'noRise' | 'noBreak'

export interface BreathingThreshold {
  t: number
  hr: number
  rate: number
}

/**
 * Second threshold from breathing: where the rate starts climbing faster. Method of Rogers
 * 2023 (Sensors 23:1973): 6th-degree polynomial of the rate over time, peak of its second
 * derivative. Tested there on 20 people CYCLING, with another strap.
 * The conditions that refuse an answer are ours.
 */
export function breathingThreshold(
  series: readonly Respiration[],
  windows: readonly WindowResult[],
  rampStart: number,
): BreathingThreshold | BreathingIssue {
  const hrs = windows.filter((w) => Number.isFinite(w.hr))
  if (hrs.length < 2) return 'fewData'
  // Up to the highest heart rate: what follows is recovery.
  const top = hrs.reduce((a, b) => (b.hr > a.hr ? b : a))
  const ramp = series.filter((r) => r.t >= rampStart && r.t <= top.t + 60)
  const pts = ramp.filter((r): r is Respiration & { rate: number } => r.rate !== null)
  if (pts.length < 30 || pts.length < 0.6 * ramp.length) return 'fewData'

  const third = Math.floor(pts.length / 3)
  const avg = (xs: typeof pts) => xs.reduce((s, r) => s + r.rate, 0) / xs.length
  if (avg(pts.slice(-third)) - avg(pts.slice(0, third)) < 5) return 'noRise'

  const t0 = pts[0].t
  const t1 = pts[pts.length - 1].t
  const c = polyfit(pts.map((r) => (2 * (r.t - t0)) / (t1 - t0) - 1), pts.map((r) => r.rate), 6)
  const at = (x: number) => c.reduce((s, k, i) => s + k * x ** i, 0)
  const bend = (x: number) => c.reduce((s, k, i) => (i < 2 ? s : s + i * (i - 1) * k * x ** (i - 2)), 0)
  // Last peak inside the curve (the ends of a polynomial bend without meaning).
  let best: number | null = null
  for (let x = -0.6; x <= 0.9; x += 0.01) if (bend(x) > 0 && bend(x) > bend(x - 0.01) && bend(x) >= bend(x + 0.01)) best = x
  if (best === null) return 'noBreak'
  const t = t0 + ((best + 1) / 2) * (t1 - t0)
  const hr = hrs.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).hr
  return { t, hr, rate: at(best) }
}

/** Agreement range (bpm) between breathing and gas exchange at the 2nd threshold in Rogers 2023. */
export const AGREE_BPM = 10
