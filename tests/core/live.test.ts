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

  it('gives the same value as the offline analysis for the same window', () => {
    const offline = analyseRR(rr).windows.find((w) => w.t === 600)! // window 540–660 s
    const live = liveAlpha1(beats, 660)!
    expect(live.alpha1).toBeCloseTo(offline.alpha1, 6)
    expect(live.hr).toBeCloseTo(offline.hr, 6)
  })
})
