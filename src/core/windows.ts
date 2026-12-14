// Time-varying analysis: one value every 5 s, computed over a 2-min window.
// Same settings as Kubios "time-varying" in the validation studies (Rogers 2021,
// Fleitas-Paniagua 2023...): 120 s window, 5 s step, value stamped at the window CENTRE.

import type { Beat } from './artifacts'
import { smoothnessPriorsDetrend, DEFAULT_LAMBDA } from './detrend'
import { dfaAlpha1, type DfaOptions } from './dfa'
import { mean } from './stats'

export interface WindowOptions extends DfaOptions {
  /** Window length in seconds (default 120). */
  windowSec?: number
  /** Step between windows in seconds (default 5). */
  stepSec?: number
  /** Smoothness priors λ (default 500). */
  lambda?: number
}

export interface WindowResult {
  /** Centre of the window (s from the start of the recording). */
  t: number
  /** Mean heart rate in the window (bpm). */
  hr: number
  /** DFA alpha1 (NaN if it could not be computed). */
  alpha1: number
  /** RMSSD in ms (time-domain index, shown for information). */
  rmssd: number
  /** % of original beats in this window that were artifacts. */
  artifactPct: number
  /** Number of clean beats used. */
  beats: number
}

export function analyseWindows(
  beats: readonly Beat[],
  artifactTimes: readonly number[],
  options: WindowOptions = {},
): WindowResult[] {
  const windowSec = options.windowSec ?? 120
  const stepSec = options.stepSec ?? 5
  const lambda = options.lambda ?? DEFAULT_LAMBDA
  if (beats.length === 0) return []

  const tEnd = beats[beats.length - 1].t
  const results: WindowResult[] = []

  for (let start = 0; start + windowSec <= tEnd; start += stepSec) {
    const end = start + windowSec
    const rr = beats.filter((b) => b.t > start && b.t <= end).map((b) => b.rr)
    const nArtifacts = artifactTimes.filter((t) => t > start && t <= end).length
    const original = rr.length + nArtifacts

    let alpha1 = NaN
    let rmssd = NaN
    if (rr.length >= 50) {
      alpha1 = dfaAlpha1(smoothnessPriorsDetrend(rr, lambda), options)
      let s = 0
      for (let i = 1; i < rr.length; i++) s += (rr[i] - rr[i - 1]) ** 2
      rmssd = Math.sqrt(s / (rr.length - 1))
    }

    results.push({
      t: start + windowSec / 2,
      hr: rr.length ? 60000 / mean(rr) : NaN,
      alpha1,
      rmssd,
      artifactPct: original ? (100 * nArtifacts) / original : 0,
      beats: rr.length,
    })
  }
  return results
}
