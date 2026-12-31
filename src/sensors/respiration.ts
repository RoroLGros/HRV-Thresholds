// Breathing rate during exercise, from three weak clues:
//  1. accelerometer: the chest rises and tilts with each breath;
//  2. ECG: the size of each heartbeat changes as the lungs fill;
//  3. RR intervals: the heart speeds up slightly on the in-breath.
//
// Running adds a trap. Clues 2 and 3 exist only once per heartbeat, so a vibration at step
// rate shows up at a FALSE slow rate: |steps/min − heart rate| (165 steps/min at 181 bpm
// looks like 16 breaths/min). The accelerometer gives the real step rate, so those false
// rates are known and ignored. Without the accelerometer, no rate is given.
//
// EXPERIMENTAL: combination and confidence rule are ours, not validated.

import type { Beat } from '../core'
import type { Signal } from './sensorLog'

export const RESP_WINDOW_SEC = 30
const F_MIN = 8
const F_MAX = 70
const FREQS = Array.from({ length: F_MAX - F_MIN + 1 }, (_, i) => F_MIN + i)
/** Half-width (per min) of a spectral peak with a 30-s window. */
const PEAK = 4

export interface RespirationInput {
  /** x, y, z at ~10 Hz (breathing). */
  slow: Signal[]
  /** x, y, z at ~25 Hz (steps). */
  fast: Signal[]
  /** One value per heartbeat: height of the ECG peak. */
  beatHeights: Signal
  beats: readonly Beat[]
}

export interface Respiration {
  /** Middle of the window (s). */
  t: number
  /** Breaths per minute; null when the clues are too weak or disagree. */
  rate: number | null
  /** Steps per minute, if walking or running. */
  cadence: number | null
}

function slice(s: Signal, from: number, to: number): Signal {
  // Times increase: binary search for the start.
  let lo = 0
  let hi = s.t.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (s.t[m] < from) lo = m + 1
    else hi = m
  }
  let end = lo
  while (end < s.t.length && s.t[end] <= to) end++
  return { t: s.t.slice(lo, end), x: s.x.slice(lo, end) }
}

/** Power at each rate (per min). Works with uneven times (heartbeats). */
function spectrum(s: Signal, from: number, to: number, freqs: readonly number[]): number[] {
  const n = s.t.length
  let mt = 0
  let mx = 0
  for (let i = 0; i < n; i++) {
    mt += s.t[i] / n
    mx += s.x[i] / n
  }
  let stt = 0
  let stx = 0
  for (let i = 0; i < n; i++) {
    stt += (s.t[i] - mt) ** 2
    stx += (s.t[i] - mt) * (s.x[i] - mx)
  }
  const slope = stt ? stx / stt : 0
  const y = s.x.map((x, i) => (x - mx - slope * (s.t[i] - mt)) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (s.t[i] - from)) / (to - from))))
  return freqs.map((f) => {
    const w = (2 * Math.PI * f) / 60
    let a = 0
    let b = 0
    for (let i = 0; i < n; i++) {
      a += y[i] * Math.cos(w * s.t[i])
      b += y[i] * Math.sin(w * s.t[i])
    }
    return a * a + b * b
  })
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)
const argmax = (xs: readonly number[]) => xs.reduce((best, v, i) => (v > xs[best] ? i : best), 0)

const STEP_FREQS = Array.from({ length: 101 }, (_, i) => 20 + 2 * i) // 20–220 per min

/** Steps per minute from the shaking of the chest, or null when still or on a bike. */
export function cadenceOf(fast: readonly Signal[], from: number, to: number): number | null {
  const parts = fast.map((s) => slice(s, from, to)).filter((s) => s.t.length > 100)
  if (parts.length < 3) return null
  const power = STEP_FREQS.map(() => 0)
  let energy = 0
  for (const p of parts) {
    const m = sum(p.x) / p.x.length
    energy += sum(p.x.map((v) => (v - m) ** 2)) / p.x.length
    spectrum(p, from, to, STEP_FREQS).forEach((v, i) => (power[i] += v))
  }
  if (Math.sqrt(energy) < 80) return null // mg: too still for steps
  // Steps are 60–220/min; the body also sways left-right at half that rate.
  const stepPower = power.map((v, i) => (STEP_FREQS[i] >= 60 ? v : 0))
  const k = argmax(stepPower)
  const near = sum(stepPower.filter((_, i) => Math.abs(i - k) <= 2))
  if (near < 0.25 * sum(stepPower)) return null
  const f = STEP_FREQS[k]
  /** Strongest power within ±4/min of a rate, compared with the main peak. */
  const at = (g: number) => Math.max(0, ...power.filter((_, i) => Math.abs(STEP_FREQS[i] - g) <= 4)) / power[k]
  // The main peak can be the steps, their sway (then nothing at half of it), or, when
  // walking, the double of the steps (then the sway shows at a quarter of it).
  if (f >= 120 && at(f / 4) > 0.1) return f / 2
  if (f < 110 && at(2 * f) > 0.1 && at(f / 2) < 0.1) return 2 * f
  return f
}

/** Where a rate f shows up when it is only seen once per heartbeat. */
export const aliasOf = (f: number, hr: number) => Math.abs(f - hr * Math.round(f / hr))

export function respirationAt(input: RespirationInput, endT: number): Respiration {
  const from = endT - RESP_WINDOW_SEC
  const t = endT - RESP_WINDOW_SEC / 2
  const none = { t, rate: null, cadence: null }
  const slow = input.slow.map((s) => slice(s, from, endT))
  if (slow.length < 3 || slow.some((s) => s.t.length < 200)) return none // about 2/3 of the window
  const cadence = cadenceOf(input.fast, from, endT)

  const beats = input.beats.filter((b) => b.t > from && b.t <= endT)
  if (beats.length < 25) return { ...none, cadence }
  const hr = (60 * (beats.length - 1)) / (beats[beats.length - 1].t - beats[0].t)

  const moving = cadence ? [cadence / 2, cadence] : []
  const away = (f: number, bad: readonly number[]) => bad.every((b) => Math.abs(f - b) > PEAK)
  const direct = FREQS.map((f) => away(f, moving))
  // Per-beat clues: no rate above half the heart rate, nor a false step rate.
  const perBeat = FREQS.map((f, i) => direct[i] && f < hr / 2 - PEAK && away(f, moving.map((m) => aliasOf(m, hr))))

  const accPower = FREQS.map(() => 0)
  for (const s of slow) spectrum(s, from, endT, FREQS).forEach((v, i) => (accPower[i] += v))
  const sources: { power: number[]; ok: boolean[] }[] = [{ power: accPower, ok: direct }]
  const heights = slice(input.beatHeights, from, endT)
  if (heights.t.length >= 25) sources.push({ power: spectrum(heights, from, endT, FREQS), ok: perBeat })
  sources.push({ power: spectrum({ t: beats.map((b) => b.t), x: beats.map((b) => b.rr) }, from, endT, FREQS), ok: perBeat })

  const shares = sources.map(({ power, ok }) => {
    const p = power.map((v, i) => (ok[i] ? v : 0))
    const total = sum(p)
    return p.map((v) => (total ? v / total : 0))
  })
  // Average over the clues that can see each rate.
  const mix = FREQS.map((_, i) => {
    const usable = shares.filter((_, s) => sources[s].ok[i])
    return usable.length ? sum(usable.map((s) => s[i])) / usable.length : 0
  })
  const k = argmax(mix)
  if (k === 0 || k === FREQS.length - 1) return { ...none, cadence }
  const [a, b, c] = [mix[k - 1], mix[k], mix[k + 1]]
  const rate = FREQS[k] + (a - 2 * b + c < 0 ? (0.5 * (a - c)) / (a - 2 * b + c) : 0)

  const share = sum(mix.filter((_, i) => Math.abs(i - k) <= PEAK)) / sum(mix)
  const agree = shares.filter((s) => sum(s) > 0 && Math.abs(argmax(s) - k) <= PEAK - 1).length
  const confident = agree >= 2 ? share >= 0.35 : agree === 1 && share >= 0.6
  return { t, rate: confident ? rate : null, cadence }
}

/** Height (top to bottom) of each heartbeat in the ECG. */
export function beatHeights(ecg: Signal): Signal {
  const { t, x } = ecg
  const out: Signal = { t: [], x: [] }
  const slope = x.map((_, i) => (i > 0 && i < x.length - 1 ? Math.abs(x[i + 1] - x[i - 1]) : 0))
  const BLOCK = 195 // 1.5 s at 130 Hz: at least one beat above 40 bpm
  const tops: number[] = []
  for (let i = 0; i < slope.length; i += BLOCK) {
    let m = 0
    for (let j = i; j < Math.min(slope.length, i + BLOCK); j++) m = Math.max(m, slope[j])
    tops.push(m)
  }
  // Threshold = 40 % of the typical steepest slope of the 5 blocks around.
  const limits = tops.map((_, k) => {
    const near = tops.slice(Math.max(0, k - 2), k + 3).sort((a, b) => a - b)
    return 0.4 * near[near.length >> 1]
  })
  const HALF = 8 // ±60 ms
  for (let i = HALF; i < x.length - HALF; i++) {
    const limit = limits[Math.floor(i / BLOCK)]
    if (!(slope[i] > limit) || limit <= 0) continue
    let lo = Infinity
    let hi = -Infinity
    for (let j = i - 2; j <= i + HALF; j++) {
      lo = Math.min(lo, x[j])
      hi = Math.max(hi, x[j])
    }
    out.t.push(t[i])
    out.x.push(hi - lo)
    i += 32 // no second beat within 250 ms
  }
  return out
}
