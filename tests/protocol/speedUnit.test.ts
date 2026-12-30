import { describe, expect, it } from 'vitest'
import { formatDuration, stepTarget, suggestProtocol, toUnit, withSpeedUnit } from '../../src/protocol/protocol'

describe('treadmill in mph', () => {
  const run = suggestProtocol({ modality: 'treadmill', time5k: 1500 })!
  const walk = suggestProtocol({ modality: 'walk' })!

  it('converts the suggested values to 0.1 mph steps', () => {
    const p = withSpeedUnit(run, 'mph') // 6.6 km/h, +0.4
    expect(toUnit(p.start, 'mph')).toBeCloseTo(4.1, 9)
    expect(toUnit(p.increment, 'mph')).toBeCloseTo(0.2, 9)
    expect(p.anchor).toBe(run.anchor)
  })

  it('every step can be set on a treadmill with 0.1 mph steps', () => {
    for (const base of [run, walk]) {
      const p = withSpeedUnit(base, 'mph')
      for (let k = 0; k < 30; k++) {
        const tenths = toUnit(stepTarget(p, k).speed!, 'mph') * 10
        expect(tenths).toBeCloseTo(Math.round(tenths), 6)
      }
    }
    expect(toUnit(stepTarget(withSpeedUnit(run, 'mph'), 5).speed!, 'mph')).toBeCloseTo(5.1, 9)
  })

  it('never rounds the increment down to zero', () => {
    const p = withSpeedUnit({ ...run, increment: 0.05 }, 'mph')
    expect(toUnit(p.increment, 'mph')).toBeCloseTo(0.1, 9)
  })

  it('leaves the bike in watts', () => {
    const bike = suggestProtocol({ modality: 'bike', ftp: 250 })!
    expect(withSpeedUnit(bike, 'mph')).toBe(bike)
  })

  it('a pace never shows 60 seconds', () => {
    expect(formatDuration(359.7)).toBe('6:00')
  })
})
