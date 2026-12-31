import { describe, expect, it } from 'vitest'
import { analyseRR, dataProgress } from '../../src/core'
import { rng, syntheticRamp } from '../../src/core/demo'

/** Random noise on the first 2.5 min, like dry electrodes. */
function noisyStart(rr: number[]) {
  const r = rng(3)
  let t = 0
  return rr.map((v) => {
    t += v / 1000
    return t < 150 ? v + 25 * r.normal() : v
  })
}

describe('noisy start', () => {
  for (const seed of [1, 2, 42]) {
    it(`does not hide or shift HRVT1 (seed ${seed})`, () => {
      const clean = syntheticRamp({ minutes: 25, seed })
      const a = analyseRR(noisyStart(clean))
      expect(a.thresholds.flags).not.toContain('starts_low')
      expect(Math.abs(a.thresholds.hrvt1!.hr - analyseRR(clean).thresholds.hrvt1!.hr)).toBeLessThan(3)
    })
  }

  it('a crossing during the warm-up is not announced', () => {
    const a = analyseRR(syntheticRamp({ minutes: 20, seed: 3 }))
    expect(dataProgress(a.windows, a.thresholds).hrvt1).toBe(true)
    expect(dataProgress(a.windows, a.thresholds, a.thresholds.hrvt1!.t + 1).hrvt1).toBe(false)
  })
})

describe('alpha1 spikes back up at the end', () => {
  // The last minutes copy the correlated rhythm of an easy effort, at a high heart rate.
  const spike = (seed: number, minutes: number, withRecovery = false) => {
    const main = syntheticRamp({ minutes: 25, seed })
    const end = syntheticRamp({ minutes: minutes * 8, seed: seed + 10, hrStart: withRecovery ? 180 : 188, hrEnd: withRecovery ? 60 : 200 })
    let t = 0
    return { main, all: [...main, ...end.filter((v) => (t += v / 1000) < minutes * 60)] }
  }

  for (const seed of [1, 2, 42]) {
    for (const withRecovery of [false, true]) {
      it(`keeps the thresholds of the decline (seed ${seed}, ${withRecovery ? 'slowing down' : 'still speeding up'})`, () => {
        const { main, all } = spike(seed, 4, withRecovery)
        const a = analyseRR(all)
        expect(a.windows[a.windows.length - 1].alpha1).toBeGreaterThan(0.9)
        expect(Math.abs(a.thresholds.hrvt1!.hr - analyseRR(main).thresholds.hrvt1!.hr)).toBeLessThan(3)
      })
    }
  }
})
