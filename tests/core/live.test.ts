import { describe, expect, it } from 'vitest'
import { liveAlpha1 } from '../../src/core/live'
import { analyseRR, toBeats } from '../../src/core'
import { syntheticRamp } from '../helpers/synthetic'

describe('live alpha1', () => {
  const rr = syntheticRamp()
  const beats = toBeats(rr)

  it('waits for 2 full minutes of data', () => {
    expect(liveAlpha1(beats, 60)).toBeNull()
    expect(liveAlpha1(beats, 125)).not.toBeNull()
  })

  it('gives about the same value as the offline analysis for the same window', () => {
    // Not identical: the artifact thresholds adapt to the surrounding beats, and live mode
    // only sees the 2-min window while the offline analysis sees the whole recording.
    const offline = analyseRR(rr).windows.find((w) => w.t === 600)! // window 540–660 s
    const live = liveAlpha1(beats, 660)!
    expect(Math.abs(live.alpha1 - offline.alpha1)).toBeLessThan(0.05)
    expect(Math.abs(live.hr - offline.hr)).toBeLessThan(1)
  })
})
