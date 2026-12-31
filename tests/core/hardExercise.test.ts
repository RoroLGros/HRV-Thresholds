import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyseRR, correctArtifacts, toBeats } from '../../src/core'
import { rng } from '../../src/core/demo'
import { parseRRText } from '../../src/import/rrFile'

/** Hard running: ~185 bpm, tiny variations, rounded to the strap's 1/1024 s. */
function hardRun(minutes: number) {
  const r = rng(5)
  const rr: number[] = []
  for (let i = 0, x = 0; i < minutes * 185; i++) {
    x = 0.7 * x + r.normal()
    rr.push((Math.round(((324 + 1.2 * x) * 1024) / 1000) * 1000) / 1024)
  }
  return rr
}
const lastAlpha = (rr: number[]) => analyseRR(rr).windows.at(-1)!.alpha1

describe('artifacts during hard exercise', () => {
  const clean = hardRun(6)

  it('normal 1–3 ms variations are not artifacts', () => {
    expect(correctArtifacts(toBeats(clean)).artifactTimes).toHaveLength(0)
  })

  it('missed beats are still found and repaired', () => {
    const rr = [...clean]
    for (const i of [900, 800, 700]) rr.splice(i, 2, rr[i] + rr[i + 1])
    const c = correctArtifacts(toBeats(rr))
    expect(c.artifactTimes).toHaveLength(3)
    expect(Math.max(...c.beats.map((b) => b.rr))).toBeLessThan(345)
  })

  it('a contact loss does not make alpha1 spike', () => {
    const rr = [...clean]
    rr.splice(rr.length - 150, 4, 430, 410, 345)
    const c = correctArtifacts(toBeats(rr))
    expect(c.artifactTimes.length).toBeGreaterThan(0)
    expect(Math.abs(lastAlpha(rr) - lastAlpha(clean))).toBeLessThan(0.1)
  })

  const file = 'data/rr_2026-12-31_11h45.txt'
  it.runIf(existsSync(file))('a real ramp has few artifacts and no excluded window', () => {
    const a = analyseRR(parseRRText(readFileSync(file, 'utf8')).rr)
    expect(a.artifactPct).toBeLessThan(1)
    expect(a.windows.every((w) => w.artifactPct <= 5)).toBe(true)
  })
})
