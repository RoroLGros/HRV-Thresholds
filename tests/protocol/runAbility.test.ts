import { describe, expect, it } from 'vitest'
import { expectedRampSec, runAnchor, suggestProtocol, type RunAbility } from '../../src/protocol/protocol'

const ABILITIES: RunAbility[] = ['none', 'breaks', 'steady', 'regular', 'training']

describe('runner without a known time', () => {
  it('each answer gives a faster start than the one before', () => {
    const starts = ABILITIES.map((runAbility) => suggestProtocol({ modality: 'treadmill', runAbility })!.start)
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    expect(new Set(starts).size).toBe(ABILITIES.length)
  })

  it('gives the first steps chosen from the literature', () => {
    for (const modality of ['treadmill', 'outdoor'] as const) {
      const starts = ABILITIES.map((runAbility) => suggestProtocol({ modality, runAbility })!.start)
      expect(starts).toEqual([3.9, 4.5, 6, 7, 7.5])
    }
  })

  it('starts at a walk or slow jog and reaches the expected zone in 8 to 16 min', () => {
    for (const modality of ['treadmill', 'outdoor'] as const) {
      for (const runAbility of ABILITIES) {
        const p = suggestProtocol({ modality, runAbility })!
        expect(p.start).toBeLessThanOrEqual(7.5)
        expect(expectedRampSec(p)! / 60).toBeGreaterThanOrEqual(8)
        expect(expectedRampSec(p)! / 60).toBeLessThanOrEqual(16)
      }
    }
  })

  it('a known time wins over the self-description', () => {
    expect(runAnchor({ modality: 'treadmill', time5k: 1500, runAbility: 'none' })).toBeCloseTo(11.04)
  })
})
