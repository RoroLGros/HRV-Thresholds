import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { correctArtifacts, findArtifacts, toBeats } from '../../src/core/artifacts'
import { parseRRText } from '../../src/import/rrFile'
import { rng } from '../helpers/synthetic'

/** Normal beats around `rr` ms: breathing modulation (4 s) + small beat-to-beat noise. */
const noisy = (n: number, rr = 400, seed = 3) => {
  const r = rng(seed)
  let t = 0
  return Array.from({ length: n }, () => {
    const v = rr + 0.03 * rr * Math.sin((2 * Math.PI * t) / 4) + 4 * r.normal()
    t += v / 1000
    return v
  })
}

const peaksOf = (rr: number[]) => {
  const p = [0]
  for (const v of rr) p.push(p[p.length - 1] + v)
  return p
}

describe('artifact correction (Lipponen & Tarvainen 2019)', () => {
  it('leaves clean data untouched', () => {
    const rr = noisy(300, 600)
    const res = correctArtifacts(toBeats(rr))
    expect(res.artifactTimes).toHaveLength(0)
    expect(res.beats.map((b) => b.rr)).toEqual(rr.map((v) => expect.closeTo(v, 9)))
  })

  it('does not flag a fast but normal heart-rate change', () => {
    // Heart rate falls from 106 to 82 bpm in 20 beats (recovery), like the first H10 recording.
    const r = rng(5)
    const rr = [
      ...Array.from({ length: 100 }, () => 566 + 6 * r.normal()),
      ...Array.from({ length: 20 }, (_, i) => 566 + (i + 1) * 9 + 6 * r.normal()),
      ...Array.from({ length: 100 }, () => 746 + 6 * r.normal()),
    ]
    expect(correctArtifacts(toBeats(rr)).artifactTimes).toHaveLength(0)
  })

  it('detects and splits a missed beat', () => {
    const rr = noisy(200)
    rr.splice(100, 2, rr[100] + rr[101])
    const art = findArtifacts(peaksOf(rr))
    expect(art.missed).toEqual([101])
    const res = correctArtifacts(toBeats(rr))
    expect(res.beats).toHaveLength(200)
    expect(Math.abs(res.beats[100].rr - 400)).toBeLessThan(15)
    expect(Math.abs(res.beats[101].rr - 400)).toBeLessThan(15)
  })

  it('detects and merges an extra beat', () => {
    const rr = noisy(200)
    rr.splice(100, 1, 150, rr[100] - 150)
    const art = findArtifacts(peaksOf(rr))
    expect(art.extra).toEqual([101])
    expect(art.missed).toEqual([])
    const res = correctArtifacts(toBeats(rr))
    expect(res.beats).toHaveLength(200)
    expect(res.artifactTimes.length).toBeGreaterThanOrEqual(2)
  })

  it('realigns an ectopic beat (short then long)', () => {
    const rr = noisy(200)
    rr[100] -= 100
    rr[101] += 100
    const art = findArtifacts(peaksOf(rr))
    expect(art.ectopic.length + art.longshort.length).toBeGreaterThan(0)
    const res = correctArtifacts(toBeats(rr))
    expect(res.beats).toHaveLength(200)
    // the 100 ms jump is smoothed out
    for (let k = 99; k <= 102; k++) expect(Math.abs(res.beats[k].rr - 400)).toBeLessThan(60)
  })

  it('keeps the recording clock, including Bluetooth gaps', () => {
    const rr = noisy(200)
    const beats = toBeats(rr).map((b, i) => (i >= 100 ? { ...b, t: b.t + 3 } : b)) // 3 s lost after beat 100
    const res = correctArtifacts(beats)
    expect(res.beats[199].t).toBeCloseTo(beats[199].t, 9)
    expect(res.beats[50].t).toBeCloseTo(beats[50].t, 9)
  })

  it('flags impossible values (0, NaN) and ignores them', () => {
    const rr = noisy(200)
    rr[50] = 0
    rr[60] = NaN
    const res = correctArtifacts(toBeats(rr).map((b, i) => (i === 60 ? { ...b, t: 25 } : b)))
    expect(res.total).toBe(200)
    expect(res.artifactTimes.length).toBeGreaterThanOrEqual(2)
    expect(res.beats.every((b) => Number.isFinite(b.rr) && b.rr > 0)).toBe(true)
  })

  // The user's first real H10 recording (private, not in git): the old median rule flagged
  // 6 normal beats during a fast deceleration. Runs only where the file exists.
  const real = 'data/rr_2026-12-14_18h03.txt'
  it.runIf(existsSync(real))('no longer flags the fast deceleration of the first real H10 recording', () => {
    const { rr } = parseRRText(readFileSync(real, 'utf8'))
    // one beat (2 intervals) instead of 6 with the previous rule
    expect(correctArtifacts(toBeats(rr)).artifactTimes.length).toBeLessThanOrEqual(2)
  })
})
