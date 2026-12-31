// Reading HRVT1 (alpha1 = 0.75) and HRVT2 (alpha1 = 0.5) from the alpha1 curve.
//
// Standard method (Rogers 2021, Fleitas-Paniagua 2023): straight-line regression of
// alpha1 against heart rate, fitted ONLY on the declining part of the curve
// (from ≈1.0 down to ≈0.5), then solved for 0.75 and 0.5.
//
// No published rule exists for choosing the start/end of that segment automatically,
// so this is OUR rule (documented and adjustable by the user):
//   start = last window with alpha1 ≥ 1.0 before alpha1 drops below 0.75
//           (or the highest alpha1 before that drop if it never reached 1.0)
//           A drop followed by a full minute back at alpha1 ≥ 1.0 while still in the lower
//           half of the heart rate range was noise (e.g. dry electrodes): it is skipped.
//           At high heart rates alpha1 can spike back up: that never cancels the decline.
//   end   = first window where the smoothed alpha1 reaches ≤ 0.45
//           (or the lowest smoothed alpha1 if it never gets there)

import type { WindowResult } from './windows'
import { linearFit, movingAverage, type LinearFit } from './stats'

export const HRVT1_ALPHA = 0.75
export const HRVT2_ALPHA = 0.5
/** Windows above this artifact % are excluded (field convention). */
export const MAX_ARTIFACT_PCT = 5
/** Above this, results are shown with a warning. */
export const WARN_ARTIFACT_PCT = 3

export type ThresholdFlag =
  | 'too_few_windows' // not enough valid data
  | 'starts_low' // alpha1 never clearly above 0.75 at the start (warm-up too hard?)
  | 'never_reached_hrvt2' // alpha1 never went down to 0.5 (test stopped too early?)
  | 'hrvt2_extrapolated' // HRVT2 is beyond the measured data
  | 'no_decline' // alpha1 does not decrease with heart rate
  | 'poor_fit' // regression explains little of the curve
  | 'high_artifacts' // some windows were excluded for artifacts
  | 'manual_bounds' // the user chose the fit segment

export interface Threshold {
  hr: number
  /** Time (s, window centre) at which the line crosses the alpha1 value: maps to speed/power. */
  t: number
}

export interface ThresholdResult {
  hrvt1: Threshold | null
  hrvt2: Threshold | null
  /** alpha1 = intercept + slope · HR on the fitted segment. */
  fitHr: LinearFit | null
  /** Segment used for the fit (window centre times, s). */
  segment: { startT: number; endT: number } | null
  flags: ThresholdFlag[]
}

export interface ThresholdOptions {
  /** Force the segment (e.g. chosen by the user on the graph). */
  bounds?: { startT: number; endT: number }
  maxArtifactPct?: number
}

const MIN_POINTS = 6
/** Windows in one minute (5 s step). */
const EASY_RUN = 12

export function findThresholds(windows: readonly WindowResult[], options: ThresholdOptions = {}): ThresholdResult {
  const maxArt = options.maxArtifactPct ?? MAX_ARTIFACT_PCT
  const flags: ThresholdFlag[] = []
  const valid = windows.filter((w) => Number.isFinite(w.alpha1) && Number.isFinite(w.hr) && w.artifactPct <= maxArt)
  if (valid.length < windows.length) flags.push('high_artifacts')

  const empty = (): ThresholdResult => ({ hrvt1: null, hrvt2: null, fitHr: null, segment: null, flags })
  if (valid.length < MIN_POINTS) {
    flags.push('too_few_windows')
    return empty()
  }

  const smooth = movingAverage(
    valid.map((w) => w.alpha1),
    4,
  )

  let startIdx: number
  let endIdx: number
  if (options.bounds) {
    flags.push('manual_bounds')
    startIdx = valid.findIndex((w) => w.t >= options.bounds!.startT)
    endIdx = valid.findLastIndex((w) => w.t <= options.bounds!.endT)
  } else {
    // Last full minute at alpha1 ≥ 1.0 in the easy part: lower half of the heart rate
    // range, before the highest heart rate (after it = recovery).
    let peakIdx = 0
    for (let i = 1; i < valid.length; i++) if (valid[i].hr > valid[peakIdx].hr) peakIdx = i
    const midHr = (Math.min(...valid.map((w) => w.hr)) + valid[peakIdx].hr) / 2
    let easyEnd = -1
    for (let i = 0, run = 0; i <= peakIdx; i++) {
      run = smooth[i] >= 1.0 && valid[i].hr <= midHr ? run + 1 : 0
      if (run >= EASY_RUN) easyEnd = i
    }
    if (easyEnd === -1 && smooth[0] < HRVT1_ALPHA) flags.push('starts_low')
    let cross = smooth.findIndex((a, i) => i > easyEnd && a < HRVT1_ALPHA)
    if (cross === -1) cross = smooth.length - 1

    startIdx = -1
    for (let i = cross; i >= 0; i--) {
      if (valid[i].alpha1 >= 1.0) {
        startIdx = i
        break
      }
    }
    if (startIdx === -1) {
      startIdx = 0
      for (let i = 1; i <= cross; i++) if (smooth[i] > smooth[startIdx]) startIdx = i
    }

    endIdx = -1
    for (let i = startIdx; i < smooth.length; i++) {
      if (smooth[i] <= 0.45) {
        endIdx = i
        break
      }
    }
    if (endIdx === -1) {
      endIdx = startIdx
      for (let i = startIdx; i < smooth.length; i++) if (smooth[i] < smooth[endIdx]) endIdx = i
    }
  }

  if (Math.min(...smooth) > HRVT2_ALPHA) flags.push('never_reached_hrvt2')

  const seg = valid.slice(startIdx, endIdx + 1)
  if (startIdx < 0 || seg.length < MIN_POINTS) {
    flags.push('too_few_windows')
    return empty()
  }

  const fitHr = linearFit(
    seg.map((w) => w.hr),
    seg.map((w) => w.alpha1),
  )
  const fitT = linearFit(
    seg.map((w) => w.t),
    seg.map((w) => w.alpha1),
  )
  const segment = { startT: seg[0].t, endT: seg[seg.length - 1].t }

  if (!(fitHr.slope < 0) || !(fitT.slope < 0)) {
    flags.push('no_decline')
    return { hrvt1: null, hrvt2: null, fitHr, segment, flags }
  }
  if (fitHr.r2 < 0.5) flags.push('poor_fit')

  const solve = (alpha: number): Threshold => ({
    hr: (alpha - fitHr.intercept) / fitHr.slope,
    t: (alpha - fitT.intercept) / fitT.slope,
  })
  const hrvt1 = solve(HRVT1_ALPHA)
  const hrvt2 = solve(HRVT2_ALPHA)
  const maxHr = Math.max(...valid.map((w) => w.hr))
  if (hrvt2.hr > maxHr) flags.push('hrvt2_extrapolated')

  return { hrvt1, hrvt2, fitHr, segment, flags }
}
