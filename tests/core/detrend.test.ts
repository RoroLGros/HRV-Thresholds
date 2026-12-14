import { describe, expect, it } from 'vitest'
import { smoothnessPriorsDetrend, smoothnessPriorsTrend } from '../../src/core/detrend'
import { whiteNoise } from '../helpers/synthetic'

describe('smoothness priors detrending', () => {
  it('removes a straight-line trend completely', () => {
    const x = Array.from({ length: 300 }, (_, i) => 800 - 0.5 * i)
    for (const v of smoothnessPriorsDetrend(x)) expect(Math.abs(v)).toBeLessThan(1e-6)
  })

  it('follows a slow drift but keeps fast beat-to-beat changes', () => {
    const noise = whiteNoise(400, 3)
    const x = noise.map((v, i) => 700 + 50 * Math.sin((2 * Math.PI * i) / 400) + 5 * v)
    const detrended = smoothnessPriorsDetrend(x)
    // The slow 50 ms sine wave is gone: what remains is close to the 5 ms noise.
    const rms = Math.sqrt(detrended.reduce((s, v) => s + v * v, 0) / detrended.length)
    expect(rms).toBeGreaterThan(3.5)
    expect(rms).toBeLessThan(6)
  })

  it('matches a direct dense solve on a small example', () => {
    const x = [800, 790, 805, 780, 760, 770, 750, 745, 760, 730]
    const lambda = 10
    const n = x.length
    // Dense A = I + λ² D2ᵀ D2, solved by Gaussian elimination.
    const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)))
    for (let k = 0; k < n - 2; k++) {
      const d = [1, -2, 1]
      for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) A[k + p][k + q] += lambda * lambda * d[p] * d[q]
    }
    const b = [...x]
    for (let c = 0; c < n; c++) {
      for (let r = c + 1; r < n; r++) {
        const f = A[r][c] / A[c][c]
        for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]
        b[r] -= f * b[c]
      }
    }
    const expected = new Array<number>(n)
    for (let r = n - 1; r >= 0; r--) {
      let s = b[r]
      for (let k = r + 1; k < n; k++) s -= A[r][k] * expected[k]
      expected[r] = s / A[r][r]
    }
    const trend = smoothnessPriorsTrend(x, lambda)
    trend.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 8))
  })
})
