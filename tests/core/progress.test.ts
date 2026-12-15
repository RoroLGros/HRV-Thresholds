import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyseRR, dataProgress } from '../../src/core'
import { syntheticRamp } from '../../src/core/demo'
import { parseRRText } from '../../src/import/rrFile'

/** RR intervals of the first `sec` seconds. */
function prefix(rr: number[], sec: number): number[] {
  let t = 0
  const out: number[] = []
  for (const v of rr) {
    t += v / 1000
    if (t > sec) break
    out.push(v)
  }
  return out
}

const progressAt = (rr: number[], sec: number) => {
  const a = analyseRR(prefix(rr, sec))
  return { p: dataProgress(a.windows, a.thresholds), a }
}

describe('dataProgress', () => {
  const rr = syntheticRamp({ minutes: 20, seed: 3 })

  it('says nothing early in the test', () => {
    expect(progressAt(rr, 5 * 60).p).toEqual({ hrvt1: false, hrvt2: false })
  })

  it('says both are covered at the end of a full ramp', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(progressAt(syntheticRamp({ minutes: 20, seed }), 20 * 60).p).toEqual({ hrvt1: true, hrvt2: true })
    }
  })

  it.runIf(existsSync('data/rr_2026-12-14_18h03.txt'))('says nothing on a recording without thresholds', () => {
    const real = parseRRText(readFileSync('data/rr_2026-12-14_18h03.txt', 'utf8')).rr
    const a = analyseRR(real)
    expect(dataProgress(a.windows, a.thresholds)).toEqual({ hrvt1: false, hrvt2: false })
  })

  it('HRVT1 comes first, and only once the person is well past it', () => {
    let first1 = -1
    let first2 = -1
    for (let s = 4 * 60; s <= 20 * 60; s += 30) {
      const { p, a } = progressAt(rr, s)
      if (p.hrvt1 && first1 < 0) {
        first1 = s
        // the crossing found then lies at least 2 min of real time before "now"
        expect(a.thresholds.hrvt1!.t).toBeLessThanOrEqual(s - 120)
      }
      if (p.hrvt2 && first2 < 0) first2 = s
      if (p.hrvt2) expect(p.hrvt1).toBe(true)
    }
    expect(first1).toBeGreaterThan(0)
    expect(first2).toBeGreaterThan(first1)
    // the early answer agrees with the full analysis (within 3 bpm)
    const full = analyseRR(rr).thresholds.hrvt1!.hr
    expect(Math.abs(progressAt(rr, first1).a.thresholds.hrvt1!.hr - full)).toBeLessThan(3)
  })
})
