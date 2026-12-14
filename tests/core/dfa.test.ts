import { describe, expect, it } from 'vitest'
import { dfaAlpha1 } from '../../src/core/dfa'
import { randomWalk, whiteNoise } from '../helpers/synthetic'

// Theory: white noise → alpha1 = 0.5 and random walk → 1.5, but only for LARGE boxes.
// With small boxes (4–16 beats) linear detrending causes a known bias: for white noise
// the expected F²(n) is proportional to (n² − 4) / n, which gives alpha1 ≈ 0.58.
// Kubios uses the same method, so the published 0.75 / 0.5 cut-offs include this bias.
function expectedWhiteNoiseAlpha1() {
  const x = [], y = []
  for (let n = 4; n <= 16; n++) {
    x.push(Math.log10(n))
    y.push(0.5 * Math.log10((n * n - 4) / n))
  }
  const mx = x.reduce((a, b) => a + b) / x.length
  const my = y.reduce((a, b) => a + b) / y.length
  let sxy = 0, sxx = 0
  x.forEach((v, i) => ((sxy += (v - mx) * (y[i] - my)), (sxx += (v - mx) ** 2)))
  return sxy / sxx
}

describe('DFA alpha1', () => {
  it('white noise gives the theoretical small-box value (≈ 0.58)', () => {
    const expected = expectedWhiteNoiseAlpha1()
    expect(expected).toBeCloseTo(0.58, 2)
    for (const seed of [1, 2, 3]) {
      expect(Math.abs(dfaAlpha1(whiteNoise(4000, seed)) - expected)).toBeLessThan(0.04)
    }
  })

  it('random walk gives alpha1 ≈ 1.5', () => {
    for (const seed of [1, 2, 3]) {
      expect(Math.abs(dfaAlpha1(randomWalk(2000, seed)) - 1.5)).toBeLessThan(0.15)
    }
  })

  it('does not depend on the units or the mean of the RR series', () => {
    const x = whiteNoise(300, 7)
    const rr = x.map((v) => 600 + 5 * v)
    expect(dfaAlpha1(rr)).toBeCloseTo(dfaAlpha1(x), 10)
  })

  it('returns NaN when the series is too short', () => {
    expect(dfaAlpha1([800, 810, 790])).toBeNaN()
  })
})

// Reference value published by Watchletic (2026) for its exact port of FatMaxxer:
// 180 beats, RR(i) = 0.82 − 0.0008 i + 0.01 sin(0.35 i) + 0.004 sin(0.91 i), i = 0..179,
// smoothness priors λ = 500, then DFA with FatMaxxer's 30 box sizes → 1.8647678968382868.
// Matching it validates our detrending + DFA + box placement against FatMaxxer,
// which itself agrees with Kubios within 1 bpm for HRVT (Rogers 2025).
import { FATMAXXER_SCALES } from '../../src/core/dfa'
import { smoothnessPriorsDetrend } from '../../src/core/detrend'

describe('cross-check with FatMaxxer', () => {
  it('reproduces the published FatMaxxer/Watchletic reference value', () => {
    const rr = Array.from(
      { length: 180 },
      (_, i) => 0.82 - i * 0.0008 + Math.sin(i * 0.35) * 0.01 + Math.sin(i * 0.91) * 0.004,
    )
    const a1 = dfaAlpha1(smoothnessPriorsDetrend(rr, 500), { scales: FATMAXXER_SCALES })
    expect(Math.abs(a1 - 1.8647678968382868)).toBeLessThan(1e-9)
  })
})
