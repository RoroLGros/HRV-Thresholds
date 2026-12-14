// Detrended Fluctuation Analysis, short-term exponent alpha1 (Peng et al. 1995).
//
// Steps:
//  1. integrate: cumulative sum of (rr - mean rr)
//  2. for each box size n (4..16 beats): cut the profile into boxes of n beats
//     (from the start AND from the end, so no beat is ignored), fit a straight
//     line in each box, and compute F(n) = RMS of the residuals
//  3. alpha1 = slope of log F(n) against log n
//
// Interpretation during exercise: ≈1.0 at easy intensity (correlated),
// 0.75 ≈ first threshold (HRVT1), 0.5 = uncorrelated "white noise" ≈ second threshold (HRVT2).

import { linearFit, mean } from './stats'

/**
 * FatMaxxer's box sizes: log-spaced from 3 to 15 and rounded, repeats kept on purpose
 * (they weight the regression). FatMaxxer was validated against Kubios (Rogers 2025, EJAP).
 * Gives alpha1 values about 0.03 higher than the plain 4..16 grid.
 */
export const FATMAXXER_SCALES: readonly number[] = [
  3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 9, 9, 9, 10, 10, 11, 12, 12, 13, 13, 14, 15, 15,
]

export interface DfaOptions {
  /** Explicit list of box sizes (overrides minBox/maxBox), e.g. FATMAXXER_SCALES. */
  scales?: readonly number[]
  /** Smallest box size in beats. Literature: 4. */
  minBox?: number
  /** Largest box size in beats. Literature: 16 (careful: NeuroKit2 default is 11, Kubios 12). */
  maxBox?: number
}

/** Fluctuation F(n) for one box size, boxes taken from both ends of the profile. */
export function fluctuation(profile: readonly number[], n: number): number {
  const N = profile.length
  const boxes = Math.floor(N / n)
  if (boxes < 1) return NaN

  // Closed-form linear fit on x = 0..n-1.
  const xm = (n - 1) / 2
  let sxx = 0
  for (let k = 0; k < n; k++) sxx += (k - xm) * (k - xm)

  let sumSq = 0
  let count = 0
  for (const fromEnd of [false, true]) {
    for (let b = 0; b < boxes; b++) {
      const start = fromEnd ? N - (b + 1) * n : b * n
      let ym = 0
      for (let k = 0; k < n; k++) ym += profile[start + k]
      ym /= n
      let sxy = 0
      for (let k = 0; k < n; k++) sxy += (k - xm) * (profile[start + k] - ym)
      const slope = sxy / sxx
      for (let k = 0; k < n; k++) {
        const r = profile[start + k] - (ym + slope * (k - xm))
        sumSq += r * r
      }
      count += n
    }
  }
  return Math.sqrt(sumSq / count)
}

/** Computes DFA alpha1 of an RR series (ms). Returns NaN if the series is too short. */
export function dfaAlpha1(rr: readonly number[], options: DfaOptions = {}): number {
  const minBox = options.minBox ?? 4
  const maxBox = options.maxBox ?? 16
  const scales = options.scales ?? Array.from({ length: maxBox - minBox + 1 }, (_, i) => minBox + i)
  if (rr.length < 2 * Math.max(...scales)) return NaN

  const m = mean(rr)
  const profile = new Array<number>(rr.length)
  let acc = 0
  for (let i = 0; i < rr.length; i++) {
    acc += rr[i] - m
    profile[i] = acc
  }

  const logN: number[] = []
  const logF: number[] = []
  for (const n of scales) {
    const f = fluctuation(profile, n)
    if (!(f > 0)) return NaN
    logN.push(Math.log10(n))
    logF.push(Math.log10(f))
  }
  return linearFit(logN, logF).slope
}
