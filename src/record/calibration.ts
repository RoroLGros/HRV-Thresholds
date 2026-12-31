// What a finished guided test tells us about the person, to adapt the next one.
// These rules are DESIGN DEFAULTS (docs/decisions.md): they only choose an easy start
// and a ramp of the right length, they are not a result shown as a measurement.

import { DOUBTFUL } from '../core'
import { rampTargetAt, type Modality, type Target } from '../protocol/protocol'
import { summarise } from './compare'
import type { Session } from './storage'

export type CalibrationKind = 'run' | 'bike'

export interface Calibration {
  /** Threshold-zone speed (km/h) or power (W). */
  anchor: number
  /** hrvt2 / hrvt1 = from that threshold; peak = no threshold, but this load was held. */
  basis: 'hrvt2' | 'hrvt1' | 'peak'
  /** Date of the test (ms). */
  at: number
}

/** Speed at HRVT1 / speed at HRVT2 in trained runners: 10.6 / 13.1 (Gronwald 2024). */
const HRVT1_TO_HRVT2 = 10.6 / 13.1
/** A threshold far below the load actually reached is suspect: never go lower than this share of it. */
const MIN_SHARE_OF_PEAK = 0.75

/** The walking test always uses the same protocol, so there is nothing to calibrate. */
export const kindOf = (m: Modality): CalibrationKind | null => (m === 'walk' ? null : m === 'bike' ? 'bike' : 'run')

export function calibrate(session: Session): Calibration | null {
  const p = session.test?.protocol
  const kind = p && kindOf(p.modality)
  if (!p || !kind || session.packets.length === 0) return null
  const load = (x: Target | null | undefined) => (kind === 'bike' ? x?.power : x?.speed)

  // Last step held to its end.
  const duration = session.packets[session.packets.length - 1].at / 1000
  const peak = load(rampTargetAt(p, duration - p.stepSec))
  if (!peak) return null

  const s = summarise(session)
  if (!s.flags.some((f) => DOUBTFUL.includes(f))) {
    const reached = (x: number | undefined) => (x && x <= peak ? x : undefined)
    const h1 = reached(load(s.hrvt1?.target))
    const h2 = s.hrvt2?.extrapolated || s.flags.includes('never_reached_hrvt2') ? undefined : reached(load(s.hrvt2?.target))
    const floor = MIN_SHARE_OF_PEAK * peak
    if (h2) return { anchor: Math.max(h2, floor), basis: 'hrvt2', at: session.startedAt }
    // No published ratio used for cycling power: only for running speed.
    if (h1 && kind === 'run') return { anchor: Math.max(h1 / HRVT1_TO_HRVT2, floor), basis: 'hrvt1', at: session.startedAt }
  }
  // No usable threshold: still informative if the person went past what we expected of them.
  return p.anchor && peak > p.anchor ? { anchor: peak, basis: 'peak', at: session.startedAt } : null
}

const MAX_TRIED = 5

/** Calibration from the most recent usable test of this kind. */
export function latestCalibration(sessions: readonly Session[], kind: CalibrationKind): Calibration | null {
  const tests = sessions
    .filter((s) => s.test && kindOf(s.test.protocol.modality) === kind)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, MAX_TRIED)
  for (const s of tests) {
    const c = calibrate(s)
    if (c) return c
  }
  return null
}
