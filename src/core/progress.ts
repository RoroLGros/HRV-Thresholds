// During a test: has the recording gone far enough past each threshold?
//
// This is OUR rule (no published one exists). It is deliberately strict, because a
// "you can stop" that comes too early would waste the test:
//  - the analysis of the data so far finds the threshold, with none of the flags that
//    make the result doubtful (start too low, no decline, poor fit, extrapolated);
//  - the crossing is at least 60 s (window centres) before the latest window, i.e. the
//    person has kept going about 2 min of real time past it (windows are 2 min long);
//  - the latest minute of valid windows is past the cutoff (its mean α1 is below it);
//  - those windows are recent (at most 1 min older than the latest one, which may
//    have been excluded for artifacts).
// The final result always comes from the full analysis after the test.

import { HRVT1_ALPHA, HRVT2_ALPHA, MAX_ARTIFACT_PCT, type ThresholdFlag, type ThresholdResult } from './thresholds'
import type { WindowResult } from './windows'
import { mean } from './stats'

export interface DataProgress {
  hrvt1: boolean
  hrvt2: boolean
}

const MARGIN_SEC = 60
const RECENT = 12 // windows = 1 min of window centres (5 s step)
export const DOUBTFUL: readonly ThresholdFlag[] = ['too_few_windows', 'starts_low', 'no_decline', 'poor_fit', 'manual_bounds']

/** Why the app cannot judge yet, when the cause is the signal and not the effort. */
export type ProgressIssue = 'noisy' | 'startsLow'

export function progressIssue(windows: readonly WindowResult[], th: ThresholdResult): ProgressIssue | null {
  const recent = windows.slice(-RECENT)
  const usable = recent.filter((w) => Number.isFinite(w.alpha1) && w.artifactPct <= MAX_ARTIFACT_PCT)
  if (recent.length === RECENT && usable.length < RECENT / 2) return 'noisy'
  return th.flags.includes('starts_low') ? 'startsLow' : null
}

/** @param rampStart time (s) of the end of the warm-up: a crossing before it is noise. */
export function dataProgress(windows: readonly WindowResult[], th: ThresholdResult, rampStart = 0): DataProgress {
  const none = { hrvt1: false, hrvt2: false }
  if (th.flags.some((f) => DOUBTFUL.includes(f)) || windows.length === 0) return none

  const valid = windows.filter((w) => Number.isFinite(w.alpha1) && Number.isFinite(w.hr) && w.artifactPct <= MAX_ARTIFACT_PCT)
  if (valid.length < RECENT) return none
  const lastT = windows[windows.length - 1].t
  const recent = valid.slice(-RECENT)
  if (lastT - recent[recent.length - 1].t > 60) return none
  const recentMean = mean(recent.map((w) => w.alpha1))

  const past = (t: number | undefined, alpha: number) =>
    t !== undefined && Number.isFinite(t) && t >= rampStart && t <= lastT - MARGIN_SEC && recentMean < alpha

  const hrvt1 = past(th.hrvt1?.t, HRVT1_ALPHA)
  const hrvt2 =
    hrvt1 &&
    !th.flags.includes('never_reached_hrvt2') &&
    !th.flags.includes('hrvt2_extrapolated') &&
    past(th.hrvt2?.t, HRVT2_ALPHA)
  return { hrvt1, hrvt2 }
}
