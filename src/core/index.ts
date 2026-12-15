// Analysis core: raw RR intervals in → alpha1 curve + HRVT1/HRVT2 out.
// No user interface code here, so it can be tested and reused everywhere.

import { correctArtifacts, toBeats, type Beat } from './artifacts'
import { analyseWindows, type WindowOptions, type WindowResult } from './windows'
import { findThresholds, type ThresholdOptions, type ThresholdResult } from './thresholds'

export * from './artifacts'
export * from './detrend'
export * from './dfa'
export * from './windows'
export * from './thresholds'
export * from './live'
export * from './progress'

export interface AnalysisOptions extends WindowOptions, ThresholdOptions {}

export interface Analysis {
  windows: WindowResult[]
  thresholds: ThresholdResult
  /** % of all beats that were artifacts. */
  artifactPct: number
  durationSec: number
}

/** Full pipeline from raw RR intervals in ms. */
export function analyseRR(rr: readonly number[], options: AnalysisOptions = {}): Analysis {
  return analyseBeats(toBeats(rr), options)
}

/**
 * @param missedTimes times (s) of beats lost in transmission (Bluetooth gaps):
 *                    counted as artifacts like the others.
 */
export function analyseBeats(raw: readonly Beat[], options: AnalysisOptions = {}, missedTimes: readonly number[] = []): Analysis {
  const corrected = correctArtifacts(raw)
  const artifactTimes = [...corrected.artifactTimes, ...missedTimes].sort((a, b) => a - b)
  const total = corrected.total + missedTimes.length
  const windows = analyseWindows(corrected.beats, artifactTimes, options)
  return {
    windows,
    thresholds: findThresholds(windows, options),
    artifactPct: total ? (100 * artifactTimes.length) / total : 0,
    durationSec: raw.length ? raw[raw.length - 1].t : 0,
  }
}
