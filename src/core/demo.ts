// Synthetic RR data with known properties: used by the tests AND by the
// "try with an example" button (clearly labelled as simulated in the app).

/** Seeded random generator (mulberry32) so tests always give the same numbers. */
export function rng(seed: number) {
  let a = seed >>> 0
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const normal = () => {
    const u = Math.max(uniform(), 1e-12)
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * uniform())
  }
  return { uniform, normal }
}

export function whiteNoise(n: number, seed = 1): number[] {
  const r = rng(seed)
  return Array.from({ length: n }, () => r.normal())
}

export function randomWalk(n: number, seed = 1): number[] {
  const r = rng(seed)
  let acc = 0
  return Array.from({ length: n }, () => (acc += r.normal()))
}

/**
 * Simulated incremental test: heart rate rises linearly from hrStart to hrEnd,
 * and beat-to-beat fluctuations go from correlated (phi=0.9, alpha1 > 1)
 * to anti-correlated (phi=-0.5, alpha1 < 0.5), like a real ramp.
 */
export function syntheticRamp(opts: { minutes?: number; hrStart?: number; hrEnd?: number; seed?: number } = {}) {
  const minutes = opts.minutes ?? 20
  const hrStart = opts.hrStart ?? 100
  const hrEnd = opts.hrEnd ?? 190
  const r = rng(opts.seed ?? 42)
  const rr: number[] = []
  let t = 0
  let x = 0
  const total = minutes * 60
  while (t < total) {
    const f = t / total
    const hr = hrStart + f * (hrEnd - hrStart)
    const phi = 0.9 - 1.4 * f
    x = phi * x + r.normal()
    const amp = 0.012 * (60000 / hr) // ~1.2% of the RR interval
    const v = 60000 / hr + amp * x
    rr.push(v)
    t += v / 1000
  }
  return rr
}
