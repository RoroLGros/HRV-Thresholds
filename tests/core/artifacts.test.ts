import { describe, expect, it } from 'vitest'
import { correctArtifacts, tolerance, toBeats } from '../../src/core/artifacts'

const steady = (n: number, rr = 400) => Array.from({ length: n }, (_, i) => rr + (i % 2 ? 3 : -3))

describe('artifact correction', () => {
  it('leaves clean data untouched', () => {
    const rr = steady(100)
    const res = correctArtifacts(toBeats(rr))
    expect(res.artifactTimes).toHaveLength(0)
    expect(res.beats.map((b) => b.rr)).toEqual(rr)
  })

  it('splits a missed beat (interval twice as long) into two', () => {
    const rr = steady(50)
    rr.splice(25, 2, rr[25] + rr[26]) // two beats merged = one missed R-peak
    const res = correctArtifacts(toBeats(rr))
    expect(res.artifactTimes).toHaveLength(1)
    expect(res.beats).toHaveLength(50)
    expect(Math.abs(res.beats[25].rr - 400)).toBeLessThan(5)
  })

  it('merges an extra beat (one interval split in two)', () => {
    const rr = steady(50)
    rr.splice(20, 1, 150, rr[20] - 150)
    const res = correctArtifacts(toBeats(rr))
    expect(res.beats).toHaveLength(50)
    expect(res.artifactTimes).toHaveLength(2)
  })

  it('drops an isolated outlier', () => {
    const rr = steady(50)
    rr[30] = 520 // +30 % at 150 bpm: impossible beat-to-beat change
    const res = correctArtifacts(toBeats(rr))
    expect(res.artifactTimes).toHaveLength(1)
    expect(res.beats).toHaveLength(49)
  })

  it('keeps timestamps of the original recording', () => {
    const rr = steady(10)
    const res = correctArtifacts(toBeats(rr))
    expect(res.beats[9].t).toBeCloseTo(rr.reduce((a, b) => a + b) / 1000, 9)
  })

  it('tolerance is 25% at rest and 5% at high heart rate', () => {
    expect(tolerance(60)).toBe(0.25)
    expect(tolerance(150)).toBe(0.05)
    expect(tolerance(87.5)).toBeCloseTo(0.15, 10)
  })
})
