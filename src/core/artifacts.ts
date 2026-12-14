// Artifact detection and correction for RR intervals from a chest strap.
//
// Most chest-strap artifacts are MISSED beats (poor contact, Bluetooth drop):
// one interval looks about twice as long as its neighbours. Less often an EXTRA
// beat splits one interval into two short ones, or an ectopic beat appears.
//
// Version 1 (simplified, documented):
//  - compare each RR to the median of its neighbours (±5 beats)
//  - ~2× (or ~3×) the median  → missed beat(s): split into equal parts
//  - very short + next beat completes it → extra beat: merge both
//  - otherwise, deviation larger than a heart-rate-dependent tolerance → artifact
//    (tolerance 25% below 80 bpm, 5% above 95 bpm, like FatMaxxer's "Auto" mode)
//    and the beat is dropped (FatMaxxer, validated vs Kubios within 1 bpm).
//
// TODO (later): port the full Lipponen & Tarvainen (2019) beat classification
// used by Kubios "automatic" correction, and compare on real H10 data.

import { median } from './stats'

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

const MIN_RR = 250 // 240 bpm
const MAX_RR = 2000 // 30 bpm
const NEIGHBOURS = 5

/** Allowed relative deviation from the local median, depending on heart rate. */
export function tolerance(hrBpm: number): number {
  if (hrBpm <= 80) return 0.25
  if (hrBpm >= 95) return 0.05
  return 0.25 + ((hrBpm - 80) / 15) * (0.05 - 0.25)
}

/** Builds beats with timestamps from raw RR intervals (ms). */
export function toBeats(rr: readonly number[]): Beat[] {
  let t = 0
  return rr.map((v) => {
    t += v / 1000
    return { t, rr: v }
  })
}

export function correctArtifacts(raw: readonly Beat[]): CorrectionResult {
  const out: Beat[] = []
  const artifactTimes: number[] = []
  const n = raw.length

  const localMedian = (i: number) => {
    const vals: number[] = []
    for (let j = Math.max(0, i - NEIGHBOURS); j <= Math.min(n - 1, i + NEIGHBOURS); j++) {
      if (j !== i && raw[j].rr >= MIN_RR && raw[j].rr <= MAX_RR) vals.push(raw[j].rr)
    }
    return vals.length ? median(vals) : raw[i].rr
  }

  for (let i = 0; i < n; i++) {
    const { t, rr } = raw[i]
    const med = localMedian(i)
    const ratio = rr / med
    const tol = tolerance(60000 / med)

    // Missed beat(s): interval ≈ 2× or 3× the normal one → split it.
    const k = Math.round(ratio)
    const splitTol = Math.min(0.2, Math.max(0.1, tol))
    if (k >= 2 && k <= 3 && Math.abs(ratio / k - 1) <= splitTol) {
      artifactTimes.push(t)
      for (let p = 1; p <= k; p++) out.push({ t: t - ((k - p) * rr) / k / 1000, rr: rr / k })
      continue
    }

    // Extra beat: this one is short and together with the next one ≈ 1 normal interval → merge.
    if (ratio < 1 - tol && i + 1 < n) {
      const merged = rr + raw[i + 1].rr
      if (Math.abs(merged / med - 1) <= tol) {
        artifactTimes.push(t, raw[i + 1].t)
        out.push({ t: raw[i + 1].t, rr: merged })
        i++
        continue
      }
    }

    // Out of physiological range, or too far from the neighbours → drop it.
    if (rr < MIN_RR || rr > MAX_RR || Math.abs(ratio - 1) > tol) {
      artifactTimes.push(t)
      continue
    }

    out.push({ t, rr })
  }

  return { beats: out, artifactTimes, total: n }
}
