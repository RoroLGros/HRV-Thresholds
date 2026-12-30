// Comparing several recordings: thresholds of each one, and whether their
// speeds / powers can really be compared.

import { analyseBeats, type ThresholdFlag } from '../core'
import { rampTargetAt, type Protocol, type Target } from '../protocol/protocol'
import type { Session } from './storage'
import { missedBeatTimes, timeBeats } from './timing'

export const MAX_COMPARED = 4

export interface ThresholdSummary {
  hr: number
  /** Ramp speed / grade / power at the threshold (guided tests only). */
  target: Target | null
  /** Beyond the measured data. */
  extrapolated: boolean
}

export interface TestSummary {
  session: Session
  hrvt1: ThresholdSummary | null
  hrvt2: ThresholdSummary | null
  flags: ThresholdFlag[]
  artifactPct: number
  /** Irregular rhythm declared: thresholds are not computed. */
  blocked: boolean
}

export function summarise(session: Session): TestSummary {
  const { beats, gaps } = timeBeats(session.packets)
  const { thresholds: th, artifactPct } = analyseBeats(beats, {}, missedBeatTimes(gaps))
  const blocked = session.test?.cautions.includes('rhythm') ?? false
  const summary = (x: typeof th.hrvt1, extrapolated: boolean): ThresholdSummary | null =>
    x && !blocked ? { hr: x.hr, target: session.test ? rampTargetAt(session.test.protocol, x.t) : null, extrapolated } : null
  return {
    session,
    hrvt1: summary(th.hrvt1, false),
    hrvt2: summary(th.hrvt2, th.flags.includes('hrvt2_extrapolated')),
    flags: blocked ? [] : th.flags,
    artifactPct,
    blocked,
  }
}

export type Comparability = 'same' | 'differentRamp' | 'differentType'

const differs = (a: number, b: number, tolerance: number) => Math.abs(a - b) > tolerance * Math.max(Math.abs(a), Math.abs(b))

function sameRamp(a: Protocol, b: Protocol): boolean {
  return (
    a.stepSec === b.stepSec &&
    a.grade === b.grade &&
    a.maxGrade === b.maxGrade &&
    // The walking test ramps the grade: its speed must match (5 km/h ≈ 3.1 mph), not its increment.
    (a.modality === 'walk' ? !differs(a.start, b.start, 0.02) : !differs(a.increment, b.increment, 0.1))
  )
}

/** The speed at a threshold depends on the test type and on how fast the ramp goes up. */
export function comparability(sessions: readonly Session[]): Comparability {
  const [first, ...rest] = sessions.map((s) => s.test?.protocol)
  if (rest.some((p) => p?.modality !== first?.modality)) return 'differentType'
  if (first && rest.some((p) => !sameRamp(first, p!))) return 'differentRamp'
  return 'same'
}
