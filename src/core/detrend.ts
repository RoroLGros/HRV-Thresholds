// Smoothness priors detrending (Tarvainen et al. 2002), as used by Kubios and FatMaxxer.
//
// It removes the slow trend from the RR series (e.g. heart rate rising during a ramp)
// before DFA, so that alpha1 reflects beat-to-beat dynamics and not the trend itself.
//
//   detrended = (I - (I + λ² D2ᵀ D2)⁻¹) · rr
//
// D2 is the second-difference matrix. (I + λ² D2ᵀ D2) is symmetric and pentadiagonal
// (only 5 non-zero diagonals), so we solve it with a fast banded Cholesky in O(N).

/** λ = 500 in all the HRVT validation studies (Rogers 2021, Schaffarczyk 2022, ...). */
export const DEFAULT_LAMBDA = 500

/** Returns the trend (low-frequency component) of `x`. */
export function smoothnessPriorsTrend(x: readonly number[], lambda = DEFAULT_LAMBDA): number[] {
  const n = x.length
  if (n < 3) return [...x]
  const l2 = lambda * lambda

  // Bands of A = I + λ² D2ᵀD2: a0 = diagonal, a1[i] = A[i][i-1], a2[i] = A[i][i-2].
  const a0 = new Float64Array(n).fill(1)
  const a1 = new Float64Array(n)
  const a2 = new Float64Array(n)
  // Each row k of D2 is (1, -2, 1) on columns k, k+1, k+2: add its outer product.
  const d = [1, -2, 1]
  for (let k = 0; k < n - 2; k++) {
    for (let p = 0; p < 3; p++) {
      const i = k + p
      a0[i] += l2 * d[p] * d[p]
      for (let q = 0; q < p; q++) {
        const j = k + q // j < i
        if (i - j === 1) a1[i] += l2 * d[p] * d[q]
        else a2[i] += l2 * d[p] * d[q]
      }
    }
  }

  // Banded Cholesky: A = L Lᵀ, L lower triangular with bandwidth 2.
  const l0 = new Float64Array(n)
  const lo1 = new Float64Array(n)
  const lo2 = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    lo2[i] = i >= 2 ? a2[i] / l0[i - 2] : 0
    lo1[i] = i >= 1 ? (a1[i] - (i >= 2 ? lo2[i] * lo1[i - 1] : 0)) / l0[i - 1] : 0
    l0[i] = Math.sqrt(a0[i] - lo1[i] * lo1[i] - lo2[i] * lo2[i])
  }

  // Solve L y = x, then Lᵀ trend = y.
  const y = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    y[i] = (x[i] - (i >= 1 ? lo1[i] * y[i - 1] : 0) - (i >= 2 ? lo2[i] * y[i - 2] : 0)) / l0[i]
  }
  const trend = new Array<number>(n)
  for (let i = n - 1; i >= 0; i--) {
    trend[i] =
      (y[i] - (i + 1 < n ? lo1[i + 1] * trend[i + 1] : 0) - (i + 2 < n ? lo2[i + 2] * trend[i + 2] : 0)) / l0[i]
  }
  return trend
}

/** Returns `x` with its smoothness-priors trend removed. */
export function smoothnessPriorsDetrend(x: readonly number[], lambda = DEFAULT_LAMBDA): number[] {
  const trend = smoothnessPriorsTrend(x, lambda)
  return x.map((v, i) => v - trend[i])
}
