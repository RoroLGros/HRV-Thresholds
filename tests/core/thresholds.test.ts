import { describe, expect, it } from 'vitest'
import { findThresholds } from '../../src/core/thresholds'
import type { WindowResult } from '../../src/core/windows'
import { analyseRR } from '../../src/core'
import { syntheticRamp } from '../helpers/synthetic'

/** Builds windows from an "ideal" alpha1(hr) curve. */
function windowsFrom(alphaOfHr: (hr: number) => number, hrFrom = 100, hrTo = 190): WindowResult[] {
  const out: WindowResult[] = []
  for (let i = 0; hrFrom + i <= hrTo; i++) {
    const hr = hrFrom + i
    out.push({ t: 60 + i * 5, hr, alpha1: alphaOfHr(hr), rmssd: 10, artifactPct: 0, beats: 200 })
  }
  return out
}

describe('threshold detection on ideal curves', () => {
  // Plateau at 1.1 until 130 bpm, then a straight decline of 0.02 per bpm.
  const curve = (hr: number) => (hr < 130 ? 1.1 : Math.max(0.2, 1.1 - 0.02 * (hr - 130)))

  it('finds HRVT1 at alpha1 = 0.75 and HRVT2 at 0.5', () => {
    const res = findThresholds(windowsFrom(curve))
    // 1.1 - 0.02 (hr - 130) = 0.75 → hr = 147.5 ; = 0.5 → hr = 160
    expect(res.hrvt1!.hr).toBeCloseTo(147.5, 0)
    expect(res.hrvt2!.hr).toBeCloseTo(160, 0)
    expect(res.flags).toEqual([])
  })

  it('flags a test that stopped before alpha1 reached 0.5', () => {
    const res = findThresholds(windowsFrom(curve, 100, 155))
    expect(res.flags).toContain('never_reached_hrvt2')
    expect(res.hrvt1!.hr).toBeCloseTo(147.5, 0)
  })

  it('flags a test that started too hard', () => {
    const res = findThresholds(windowsFrom(curve, 150, 190))
    expect(res.flags).toContain('starts_low')
  })

  it('ignores windows with more than 5% artifacts', () => {
    const w = windowsFrom(curve)
    w[50] = { ...w[50], alpha1: 3, artifactPct: 12 } // garbage window
    const res = findThresholds(w)
    expect(res.flags).toContain('high_artifacts')
    expect(res.hrvt1!.hr).toBeCloseTo(147.5, 0)
  })

  it('uses the segment chosen by the user when given', () => {
    const w = windowsFrom(curve)
    const res = findThresholds(w, { bounds: { startT: w[30].t, endT: w[60].t } })
    expect(res.flags).toContain('manual_bounds')
    expect(res.segment).toEqual({ startT: w[30].t, endT: w[60].t })
  })

  it('refuses to answer when alpha1 does not decline', () => {
    const res = findThresholds(windowsFrom(() => 1.0))
    expect(res.hrvt1).toBeNull()
  })
})

describe('full pipeline on a simulated ramp test', () => {
  const rr = syntheticRamp()

  it('alpha1 starts above 1 and ends below 0.5', () => {
    const { windows } = analyseRR(rr)
    expect(windows[0].alpha1).toBeGreaterThan(0.95)
    expect(windows[windows.length - 1].alpha1).toBeLessThan(0.5)
  })

  it('finds HRVT1 below HRVT2, both inside the test', () => {
    const { thresholds } = analyseRR(rr)
    expect(thresholds.hrvt1).not.toBeNull()
    expect(thresholds.hrvt1!.hr).toBeGreaterThan(110)
    expect(thresholds.hrvt2!.hr).toBeLessThan(190)
    expect(thresholds.hrvt2!.hr - thresholds.hrvt1!.hr).toBeGreaterThan(5)
  })

  it('3% missed beats move the thresholds by less than 3 bpm', () => {
    const clean = analyseRR(rr).thresholds
    const noisy = [...rr]
    for (let i = 100; i < noisy.length - 1; i += 33) noisy.splice(i, 2, noisy[i] + noisy[i + 1])
    const res = analyseRR(noisy)
    expect(res.artifactPct).toBeGreaterThan(2)
    expect(Math.abs(res.thresholds.hrvt1!.hr - clean.hrvt1!.hr)).toBeLessThan(3)
    expect(Math.abs(res.thresholds.hrvt2!.hr - clean.hrvt2!.hr)).toBeLessThan(3)
  })
})
