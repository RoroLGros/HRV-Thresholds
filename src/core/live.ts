// Live DFA-alpha1: the same calculation as the offline analysis (artifact correction,
// λ=500 detrending, boxes 4–16), on the most recent 2-min window.

import { correctArtifacts, type Beat } from './artifacts'
import { smoothnessPriorsDetrend } from './detrend'
import { dfaAlpha1 } from './dfa'
import { mean } from './stats'

export interface LiveValue {
  /** End of the window (s). */
  t: number
  alpha1: number
  hr: number
  artifactPct: number
}

/**
 * alpha1 over the 120 s ending at `endT`. Returns null until 2 full minutes of data exist
 * (or if the window has too few clean beats).
 */
export function liveAlpha1(beats: readonly Beat[], endT: number, windowSec = 120, extraArtifacts = 0): LiveValue | null {
  if (beats.length === 0 || beats[0].t > endT - windowSec + 5) return null
  const inWindow = beats.filter((b) => b.t > endT - windowSec && b.t <= endT)
  const { beats: clean, artifactTimes } = correctArtifacts(inWindow)
  if (clean.length < 50) return null
  const rr = clean.map((b) => b.rr)
  const total = inWindow.length + extraArtifacts
  return {
    t: endT,
    alpha1: dfaAlpha1(smoothnessPriorsDetrend(rr)),
    hr: 60000 / mean(rr),
    artifactPct: total ? (100 * (artifactTimes.length + extraArtifacts)) / total : 0,
  }
}
