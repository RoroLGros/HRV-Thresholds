// Small statistics helpers used by the analysis core.

export function mean(xs: ArrayLike<number>): number {
  let s = 0
  for (let i = 0; i < xs.length; i++) s += xs[i]
  return s / xs.length
}

export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export interface LinearFit {
  intercept: number
  slope: number
  /** Coefficient of determination (0..1). */
  r2: number
  n: number
}

/** Ordinary least squares fit y = intercept + slope * x. */
export function linearFit(x: ArrayLike<number>, y: ArrayLike<number>): LinearFit {
  const n = x.length
  const mx = mean(x)
  const my = mean(y)
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx
    const dy = y[i] - my
    sxx += dx * dx
    sxy += dx * dy
    syy += dy * dy
  }
  const slope = sxy / sxx
  const intercept = my - slope * mx
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy)
  return { intercept, slope, r2, n }
}

/** Centred moving average (window of `size` points, shrinks at the edges). */
export function movingAverage(xs: readonly number[], size: number): number[] {
  const half = Math.floor(size / 2)
  return xs.map((_, i) => {
    const from = Math.max(0, i - half)
    const to = Math.min(xs.length, i + half + 1)
    let s = 0
    for (let j = from; j < to; j++) s += xs[j]
    return s / (to - from)
  })
}
