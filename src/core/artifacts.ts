// Artifact detection and correction for RR intervals from a chest strap.
//
// Method: Lipponen & Tarvainen (2019), "A robust algorithm for heart rate variability
// time series artefact correction using novel beat classification", J Med Eng Technol
// 43(3):173-181 — the "automatic" correction of Kubios HRV.
//
// Each beat is classified as ectopic, missed, extra or long/short using thresholds that
// adapt to the local variability (rolling quartiles over 91 beats), so a fast but normal
// heart-rate change is not mistaken for an artifact. Then:
//   - extra beat   → removed (its two intervals merged)
//   - missed beat  → a beat is inserted halfway
//   - ectopic / long-short → the beat is moved halfway between its neighbours
// The detection/correction is repeated while it keeps finding fewer artifacts.
//
// Port of CardioTrace engine.js (lipponenFindArtifacts / lipponenCorrectPeaks /
// lipponenFixPeaks), itself a step-by-step port of NeuroKit2 0.2.13 signal_fixpeaks
// (method "kubios"): same constants, rolling windows, padding and flow control.
//
// CardioTrace — MIT License — Copyright (c) 2026 Matías Castillo-Aguilar
// Permission is hereby granted, free of charge, to any person obtaining a copy of this
// software and associated documentation files (the "Software"), to deal in the Software
// without restriction, including without limitation the rights to use, copy, modify,
// merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
// permit persons to whom the Software is furnished to do so, subject to the following
// conditions: The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
// WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.

export interface Beat {
  /** Time (s) at the END of this interval, measured from the start of the recording. */
  t: number
  /** RR interval in ms. */
  rr: number
}

export interface CorrectionResult {
  /** Clean beats, ready for analysis. */
  beats: Beat[]
  /** End times (s) of the ORIGINAL intervals that were flagged as artifacts. */
  artifactTimes: number[]
  /** Number of original intervals. */
  total: number
}

export interface ArtifactIndices {
  /** Peak indices (peak k = end of interval k-1). */
  ectopic: number[]
  missed: number[]
  extra: number[]
  longshort: number[]
}

const C1 = 0.13
const C2 = 0.17
const ALPHA = 5.2
const WINDOW = 91
const MEDFILT = 11
/**
 * OUR additions to the published method, for hard exercise:
 * there, beats differ by only 1–3 ms, close to the strap's 1 ms resolution, so the adaptive
 * threshold shrinks to almost nothing and flags normal beats.
 */
/** Smallest change (s) that can be an artifact. Real ones (missed, ectopic) are far larger. */
const MIN_THRESHOLD = 0.01
/**
 * After correction, a group of beats still this far from the local median is dropped if it adds
 * or loses time overall (strap contact lost). A misplaced beat is short then long: it balances.
 */
const RESIDUAL_SHARE = 0.08
/** Time a group must add or lose to be dropped, as a share of one beat. */
const LOST_TIME_SHARE = 0.25
/** Only during exercise (median RR below this, ms): at rest, breathing alone can do it. */
const RESIDUAL_MAX_RR = 500

/** Builds beats with timestamps from raw RR intervals (ms). */
export function toBeats(rr: readonly number[]): Beat[] {
  let t = 0
  return rr.map((v) => {
    t += v / 1000
    return { t, rr: v }
  })
}

/** Centred rolling quantiles (pandas center=True, min_periods=1, linear interpolation, NaN ignored). */
function rollingQuantiles(x: ArrayLike<number>, w: number, qs: number[]): Float64Array[] {
  const n = x.length
  const h = (w - 1) >> 1
  const win: number[] = []
  const out = qs.map(() => new Float64Array(n))
  const pos = (v: number) => {
    let lo = 0
    let hi = win.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (win[m] < v) lo = m + 1
      else hi = m
    }
    return lo
  }
  const ins = (v: number) => {
    if (!Number.isNaN(v)) win.splice(pos(v), 0, v)
  }
  const del = (v: number) => {
    if (!Number.isNaN(v)) win.splice(pos(v), 1)
  }
  for (let k = 0; k <= Math.min(h, n - 1); k++) ins(x[k])
  for (let k = 0; k < n; k++) {
    if (k > 0) {
      if (k + h < n) ins(x[k + h])
      if (k - h - 1 >= 0) del(x[k - h - 1])
    }
    const m = win.length
    qs.forEach((q, qi) => {
      if (!m) {
        out[qi][k] = NaN
        return
      }
      const p = q * (m - 1)
      const lo = Math.floor(p)
      out[qi][k] = lo + 1 < m ? win[lo] + (win[lo + 1] - win[lo]) * (p - lo) : win[lo]
    })
  }
  return out
}

function threshold(sig: ArrayLike<number>): Float64Array {
  const [q1, q3] = rollingQuantiles(Array.from(sig, Math.abs), WINDOW, [0.25, 0.75])
  return q1.map((v, k) => Math.max(MIN_THRESHOLD, ALPHA * ((q3[k] - v) / 2)))
}

const nmax = (a: number, b: number) => (Number.isNaN(a) || Number.isNaN(b) ? NaN : Math.max(a, b))
const nmin = (a: number, b: number) => (Number.isNaN(a) || Number.isNaN(b) ? NaN : Math.min(a, b))

/** Classifies beats. `peaks` = R-peak times in ms. */
export function findArtifacts(peaks: readonly number[]): ArtifactIndices {
  const out: ArtifactIndices = { ectopic: [], missed: [], extra: [], longshort: [] }
  const n = peaks.length
  if (n < 4) return out

  const rr = new Float64Array(n)
  for (let k = 1; k < n; k++) rr[k] = (peaks[k] - peaks[k - 1]) / 1000
  let s = 0
  for (let k = 1; k < n; k++) s += rr[k]
  rr[0] = s / (n - 1)

  const drrs = new Float64Array(n)
  for (let k = 1; k < n; k++) drrs[k] = rr[k] - rr[k - 1]
  s = 0
  for (let k = 1; k < n; k++) s += drrs[k]
  drrs[0] = s / (n - 1)
  const th1 = threshold(drrs)
  for (let k = 0; k < n; k++) drrs[k] = th1[k] !== 0 ? drrs[k] / th1[k] : NaN

  // Subspaces S12 / S22 (reflect padding of 2)
  const pad = 2
  const P = (k: number) => {
    let i = k - pad
    if (i < 0) i = -i
    if (i > n - 1) i = 2 * (n - 1) - i
    return drrs[i]
  }
  const s12 = new Float64Array(n)
  const s22 = new Float64Array(n)
  for (let d = pad; d < pad + n; d++) {
    const v = P(d)
    if (v > 0) s12[d - pad] = nmax(P(d - 1), P(d + 1))
    else if (v < 0) s12[d - pad] = nmin(P(d - 1), P(d + 1))
    if (v >= 0) s22[d - pad] = nmin(P(d + 1), P(d + 2))
    else if (v < 0) s22[d - pad] = nmax(P(d + 1), P(d + 2))
  }

  const [medrr] = rollingQuantiles(rr, MEDFILT, [0.5])
  const mrrs = new Float64Array(n)
  for (let k = 0; k < n; k++) {
    const m = rr[k] - medrr[k]
    mrrs[k] = m < 0 ? m * 2 : m
  }
  const th2 = threshold(mrrs)
  for (let k = 0; k < n; k++) mrrs[k] = th2[k] !== 0 ? mrrs[k] / th2[k] : NaN

  // Decision flow of Figure 1 (and NeuroKit2's loop)
  let i = 0
  while (i < n - 2) {
    if (Math.abs(drrs[i]) <= 1) {
      i++
      continue
    }
    const eq1 = drrs[i] > 1 && s12[i] < -C1 * drrs[i] - C2
    const eq2 = drrs[i] < -1 && s12[i] > -C1 * drrs[i] + C2
    if (eq1 || eq2) {
      out.ectopic.push(i)
      i++
      continue
    }
    if (!(Math.abs(drrs[i]) > 1 || Math.abs(mrrs[i]) > 3)) {
      i++
      continue
    }
    const cands = [i]
    if (Math.abs(drrs[i + 1]) < Math.abs(drrs[i + 2])) cands.push(i + 1)
    for (const j of cands) {
      const eq3 = drrs[j] > 1 && s22[j] < -1
      const eq4 = Math.abs(mrrs[j]) > 3
      const eq5 = drrs[j] < -1 && s22[j] > 1
      if (!(eq3 || eq4 || eq5)) {
        i++
        continue
      }
      const eq6 = Math.abs(rr[j] / 2 - medrr[j]) < th2[j]
      const eq7 = Math.abs(rr[j] + rr[j + 1] - medrr[j]) < th2[j]
      if (eq5 && eq7) out.extra.push(j)
      else if (eq3 && eq6) out.missed.push(j)
      else out.longshort.push(j)
      i++
    }
  }
  return out
}

function shiftIdx(src: number[], upd: number[], delta: number): number[] {
  if (!upd.length) return upd
  for (const s of src) upd = upd.map((u) => (u > s ? u + delta : u))
  return [...new Set(upd)].sort((a, b) => a - b)
}

/** NeuroKit2 _correct_artifacts, on float peaks (no rounding). */
export function correctPeaks(art: ArtifactIndices, peaks: readonly number[]): number[] {
  let pk = Array.from(peaks)
  let { missed, ectopic, longshort } = art
  const { extra } = art
  if (extra.length) {
    const del = new Set(extra)
    pk = pk.filter((_, k) => !del.has(k))
    missed = shiftIdx(extra, missed, -1)
    ectopic = shiftIdx(extra, ectopic, -1)
    longshort = shiftIdx(extra, longshort, -1)
  }
  if (missed.length) {
    const valid = missed.filter((m) => m > 1 && m < pk.length)
    const added = valid.map((m) => pk[m - 1] + (pk[m] - pk[m - 1]) / 2)
    const res: number[] = []
    let a = 0
    for (let k = 0; k < pk.length; k++) {
      while (a < valid.length && valid[a] === k) res.push(added[a++])
      res.push(pk[k])
    }
    pk = res
    ectopic = shiftIdx(missed, ectopic, 1)
    longshort = shiftIdx(missed, longshort, 1)
  }
  const realign = (idcs: number[]) => {
    const valid = idcs.filter((m) => m > 1 && m < pk.length - 1)
    if (!valid.length) return
    const interp = valid.map((m) => pk[m - 1] + (pk[m + 1] - pk[m - 1]) / 2)
    const del = new Set(valid)
    pk = pk
      .filter((_, k) => !del.has(k))
      .concat(interp)
      .sort((x, y) => x - y)
  }
  realign(ectopic)
  realign(longshort)
  return pk
}

const count = (a: ArtifactIndices) => a.ectopic.length + a.missed.length + a.extra.length + a.longshort.length

/** Detect + correct, repeated while the number of artifacts keeps decreasing. */
export function fixPeaks(peaks: readonly number[]): { first: ArtifactIndices; peaks: number[]; iterations: number } {
  let art = findArtifacts(peaks)
  const first = art
  let clean = correctPeaks(art, peaks)
  let iterations = 1
  let nCur = count(art)
  for (;;) {
    const next = findArtifacts(clean)
    const nPrev = nCur
    nCur = count(next)
    if (nCur >= nPrev) break
    art = next
    clean = correctPeaks(art, clean)
    iterations++
  }
  return { first, peaks: clean, iterations }
}

export function correctArtifacts(raw: readonly Beat[]): CorrectionResult {
  const total = raw.length
  // Values that cannot be placed on a time line are artifacts; the method runs on the rest.
  const valid = raw.filter((b) => Number.isFinite(b.rr) && b.rr > 0)
  const artifactTimes = raw.filter((b) => !(Number.isFinite(b.rr) && b.rr > 0)).map((b) => b.t)
  const n = valid.length
  if (!n) return { beats: [], artifactTimes, total }

  // Peaks from the cumulative RR (ms); peak k ends interval k-1.
  const peaks = [0]
  for (let k = 0; k < n; k++) peaks.push(peaks[k] + valid[k].rr)
  // Recording clock at each raw peak (handles Bluetooth gaps, where t jumps more than RR).
  const clock = [valid[0].t - valid[0].rr / 1000, ...valid.map((b) => b.t)]

  const fx = fixPeaks(peaks)

  // Flag original intervals: ectopic and extra beats disturb two intervals (j-1 and j).
  const bad = new Set<number>()
  const mark = (j: number, two: boolean) => {
    if (j - 1 >= 0 && j - 1 < n) bad.add(j - 1)
    if (two && j < n) bad.add(j)
  }
  fx.first.ectopic.forEach((j) => mark(j, true))
  fx.first.extra.forEach((j) => mark(j, true))
  fx.first.missed.forEach((j) => mark(j, false))
  fx.first.longshort.forEach((j) => mark(j, false))
  for (const k of bad) artifactTimes.push(valid[k].t)
  artifactTimes.sort((a, b) => a - b)

  // Corrected peaks → intervals, timed by mapping peak positions onto the recording clock.
  const toTime = (p: number) => {
    const last = peaks.length - 1
    if (p <= peaks[0]) return clock[0] + (p - peaks[0]) / 1000
    if (p >= peaks[last]) return clock[last] + (p - peaks[last]) / 1000
    let lo = 0
    let hi = last
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1
      if (peaks[m] <= p) lo = m
      else hi = m
    }
    return clock[lo] + ((clock[hi] - clock[lo]) * (p - peaks[lo])) / (peaks[hi] - peaks[lo])
  }
  const beats: Beat[] = []
  for (let k = 1; k < fx.peaks.length; k++) {
    beats.push({ t: toTime(fx.peaks[k]), rr: fx.peaks[k] - fx.peaks[k - 1] })
  }

  // Garbled beats (strap losing contact) that the method moved but could not repair.
  const [med] = rollingQuantiles(beats.map((b) => b.rr), MEDFILT, [0.5])
  const share = beats.map((b, k) => (med[k] < RESIDUAL_MAX_RR ? b.rr / med[k] - 1 : 0))
  const dropped = new Set<number>()
  for (let k = 0; k < share.length; k++) {
    let end = k
    let lost = 0
    while (end < share.length && Math.abs(share[end]) > RESIDUAL_SHARE) lost += share[end++]
    if (Math.abs(lost) > LOST_TIME_SHARE) for (let j = k; j < end; j++) dropped.add(j)
    if (end > k) k = end
  }
  return { beats: beats.filter((_, k) => !dropped.has(k)), artifactTimes, total }
}
