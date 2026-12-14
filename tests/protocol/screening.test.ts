import { describe, expect, it } from 'vitest'
import { assess, emptyHealth, emptyReadiness } from '../../src/protocol/screening'

const ok = { ...emptyHealth, attested: true }

describe('screening', () => {
  it('needs the Q-AAP+ attestation', () => {
    expect(assess(emptyHealth, emptyReadiness).blockers).toEqual(['attest'])
    expect(assess(ok, emptyReadiness)).toEqual({ blockers: [], cautions: [] })
  })

  it('no test when sick', () => {
    expect(assess(ok, { ...emptyReadiness, sick: true }).blockers).toEqual(['sick'])
  })

  it('irregular rhythm blocks thresholds, not the recording', () => {
    expect(assess({ ...ok, rhythm: true }, emptyReadiness)).toEqual({ blockers: [], cautions: ['rhythm'] })
  })

  it('medication, conditions, pregnancy and age give a "not validated" label', () => {
    expect(assess({ ...ok, drugs: true }, emptyReadiness).cautions).toEqual(['notValidated'])
    expect(assess({ ...ok, pregnant: true }, emptyReadiness).cautions).toEqual(['notValidated'])
    expect(assess(ok, emptyReadiness, 16).cautions).toEqual(['notValidated'])
    expect(assess(ok, emptyReadiness, 75).cautions).toEqual(['notValidated'])
    expect(assess(ok, emptyReadiness, 30).cautions).toEqual([])
  })

  it('recent hard exercise gives a fatigue caution', () => {
    expect(assess(ok, { ...emptyReadiness, exercisedToday: true }).cautions).toEqual(['fatigue'])
  })
})
