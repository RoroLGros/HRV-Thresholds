import { describe, expect, it } from 'vitest'
import { syntheticRamp } from '../../src/core/demo'
import { suggestProtocol, type Protocol } from '../../src/protocol/protocol'
import { calibrate, latestCalibration } from '../../src/record/calibration'
import type { Session } from '../../src/record/storage'

const run = suggestProtocol({ modality: 'treadmill', runAbility: 'steady' })!
const walk = suggestProtocol({ modality: 'walk' })!

function session(rr: number[], protocol: Protocol, startedAt = 1): Session {
  let at = 0
  const packets = rr.map((v) => ({ rr: [v], at: (at += v) }))
  return { id: String(startedAt), name: '', startedAt, updatedAt: 0, finished: true, packets, test: { protocol, mode: 'full', cautions: [] } }
}
const ramp = (minutes: number) => syntheticRamp({ minutes, seed: 2 })
/** Steady 100 bpm with a slow wave: no threshold to find. */
const flat = (minutes: number) => Array.from({ length: minutes * 100 }, (_, i) => 600 + 20 * Math.sin(i / 8))

describe('adapting the next test', () => {
  it('uses the thresholds when the test found them', () => {
    const c = calibrate(session(ramp(25), run))!
    expect(c.basis).toBe('hrvt2')
    expect(c.anchor).toBeGreaterThan(run.start)
  })

  it('without thresholds, uses the last completed step if it beat the estimate', () => {
    // 5 min warm-up + 25 min of ramp from 6 km/h, +0.5 per min.
    const c = calibrate(session(flat(30), run))!
    expect(c.basis).toBe('peak')
    expect(c.anchor).toBeGreaterThan(run.anchor!)
    const next = suggestProtocol({ modality: 'treadmill', runAbility: 'steady', testAnchor: c.anchor })!
    expect(next.start).toBeGreaterThan(run.start)
  })

  it('learns nothing from a short test, a warm-up or a walk', () => {
    expect(calibrate(session(flat(8), run))).toBeNull()
    expect(calibrate(session(flat(4), run))).toBeNull()
    expect(calibrate(session(ramp(25), walk))).toBeNull()
  })

  it('takes the most recent usable test of the same kind', () => {
    const all = [session(flat(30), run, 1), session(ramp(25), run, 2), session(flat(8), run, 3)]
    expect(latestCalibration(all, 'run')!.at).toBe(2)
    expect(latestCalibration(all, 'bike')).toBeNull()
  })
})
