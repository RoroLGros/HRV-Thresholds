// Guided incremental test: protocol suggestion from the user's profile, and the
// target (speed / grade / power) at any moment of the test.
//
// Evidence behind the rules (docs/decisions.md, literature review):
//  - steps of 2 min or less (≥ 3-min stages underestimate HRVT2, Tanner 2024);
//  - start load and ramp slope barely change HR thresholds (Fleitas-Paniagua 2023),
//    so individualisation only aims to start easy (α1 ≥ 1) and reach the threshold
//    zone in about 10–16 min of ramp.
// The anchors (5k × 0.92, 10k × 0.97, FTP…) are DESIGN DEFAULTS, not validated
// equations: the app presents them as editable suggestions.

export type Modality = 'treadmill' | 'outdoor' | 'bike' | 'walk'
export type Level = 'untrained' | 'recreational' | 'trained'

/** What a runner without a known time can do now, from least to most trained. */
export type RunAbility = 'none' | 'breaks' | 'steady' | 'regular' | 'training'

/** Unit shown on the treadmill. Speeds are always stored in km/h. */
export type SpeedUnit = 'kmh' | 'mph'

export interface Profile {
  modality: Modality
  birthYear?: number
  /** Only needed for cycling without an FTP. */
  weightKg?: number
  /** Recent race or time-trial times, in seconds. */
  time5k?: number
  time10k?: number
  /** Used only when there is no 5k or 10k time. */
  runAbility?: RunAbility
  /** Threshold-zone speed (km/h) or power (W) measured by this person's last test: wins over the rest. */
  testAnchor?: number
  ftp?: number
  level?: Level
}

export interface Protocol {
  modality: Modality
  warmupSec: number
  /** km/h (run, walk) or W (bike). */
  warmupTarget: number
  /** First step of the ramp: km/h or W (for walk: the constant speed). */
  start: number
  /** Added at each step: km/h or W (for walk: speed added once the max grade is reached). */
  increment: number
  stepSec: number
  /** Treadmill grade (%), constant. Walk: grade added per step up to maxGrade. */
  grade?: number
  maxGrade?: number
  /** Expected threshold zone (≈ HRVT2) from the profile; used only for the expected duration. */
  anchor?: number
  /** Treadmill unit: speeds fall on 0.1 steps of this unit. Absent = km/h. */
  speedUnit?: SpeedUnit
}

export interface Target {
  /** km/h */
  speed?: number
  /** % */
  grade?: number
  /** W */
  power?: number
}

export const MAX_STEP_SEC = 120

const round1 = (x: number) => Math.round(x * 10) / 10
const KM_PER_MILE = 1.609344
/** km/h → the given unit. */
export const toUnit = (kmh: number, unit: SpeedUnit = 'kmh') => (unit === 'mph' ? kmh / KM_PER_MILE : kmh)
/** The given unit → km/h. */
export const fromUnit = (v: number, unit: SpeedUnit = 'kmh') => (unit === 'mph' ? v * KM_PER_MILE : v)
/** Rounds a speed (km/h) to what the treadmill can be set to: 0.1 of its unit. */
const roundSpeed = (kmh: number, unit?: SpeedUnit) => fromUnit(round1(toUnit(kmh, unit)), unit)
const round5 = (x: number) => Math.round(x / 5) * 5
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** "25:00", "25", "1:02:30" → seconds. Returns undefined if not a time. */
export function parseDuration(text: string): number | undefined {
  const parts = text.trim().split(':')
  if (parts.length === 0 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return undefined
  const n = parts.map(Number)
  const sec = n.length === 3 ? n[0] * 3600 + n[1] * 60 + n[2] : n.length === 2 ? n[0] * 60 + n[1] : n[0] * 60
  return sec > 0 ? sec : undefined
}

export function formatDuration(seconds: number): string {
  const sec = Math.round(seconds)
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`
}

/** Speed (km/h) → pace (s per km). */
export const paceOf = (kmh: number) => 3600 / kmh

/**
 * Threshold-zone speed (km/h) guessed from what the person can do. Rough design
 * defaults, low on purpose: too low only makes the test longer, too high starts too hard.
 * First step = 60 %: 3.9, 4.5, 6, 7 and 7.5 km/h (sources: docs/hrvt-protocol-speeds.md).
 */
const ABILITY_ANCHOR: Record<RunAbility, number> = { none: 6.5, breaks: 7.5, steady: 10, regular: 11.7, training: 12.5 }

/** Expected threshold-zone speed for runners (km/h): last test, else 5k or 10k time, else ability. */
export function runAnchor(p: Profile): number | undefined {
  if (p.testAnchor) return p.testAnchor
  if (p.time5k) return (5 / (p.time5k / 3600)) * 0.92
  if (p.time10k) return (10 / (p.time10k / 3600)) * 0.97
  if (p.runAbility) return ABILITY_ANCHOR[p.runAbility]
  return undefined
}

const WKG_ANCHOR: Record<Level, number> = { untrained: 1.75, recreational: 2.75, trained: 3.75 }

/** Validated bike ramps are 15–30 W/min (Fleitas-Paniagua 2023). */
const MIN_BIKE_SLOPE = 15
/** Below this FTP (≈ untrained), a 15 W/min ramp would reach FTP in ~5 min: keep a gentler slope. */
const BEGINNER_FTP = 150

/** Suggested protocol, or null if the profile lacks the data it needs. */
export function suggestProtocol(p: Profile): Protocol | null {
  switch (p.modality) {
    case 'treadmill': {
      const anchor = runAnchor(p)
      if (!anchor) return null
      const start = round1(0.6 * anchor)
      // The self-description is rough: a steeper ramp keeps the test short if it is too low.
      const rough = !p.testAnchor && !p.time5k && !p.time10k
      return {
        modality: 'treadmill',
        warmupSec: 300,
        warmupTarget: round1(0.5 * anchor),
        start,
        increment: clamp(round1((anchor - start) / (rough ? 8 : 12)), 0.3, 0.6),
        stepSec: 60,
        grade: 1,
        anchor,
      }
    }
    case 'outdoor': {
      const anchor = runAnchor(p)
      if (!anchor) return null
      const start = round1(0.6 * anchor)
      return {
        modality: 'outdoor',
        warmupSec: 300,
        warmupTarget: round1(0.5 * anchor),
        start,
        increment: clamp(round1((anchor - start) / 6), 0.6, 0.8),
        stepSec: 120,
        anchor,
      }
    }
    case 'bike': {
      const ftp = p.testAnchor ?? p.ftp
      if (ftp) {
        return {
          modality: 'bike',
          warmupSec: 300,
          warmupTarget: round5(0.4 * ftp),
          start: round5(0.48 * ftp),
          increment: ftp < BEGINNER_FTP ? clamp(Math.round(0.04 * ftp), 5, 15) : clamp(Math.round(0.04 * ftp), MIN_BIKE_SLOPE, 30),
          stepSec: 60,
          anchor: ftp,
        }
      }
      if (!p.weightKg || !p.level) return null
      const anchor = WKG_ANCHOR[p.level] * p.weightKg
      return {
        modality: 'bike',
        warmupSec: 300,
        warmupTarget: round5(0.4 * anchor),
        start: round5((p.level === 'untrained' ? 1.0 : 1.5) * p.weightKg),
        increment: p.level === 'untrained' ? (p.weightKg < 70 ? 10 : 15) : MIN_BIKE_SLOPE,
        stepSec: 60,
        anchor,
      }
    }
    case 'walk':
      return { modality: 'walk', warmupSec: 180, warmupTarget: 4, start: 5, increment: 0.3, stepSec: 60, grade: 1, maxGrade: 12 }
  }
}

/** Changes the treadmill unit, moving the speeds to 0.1 steps of the new unit. */
export function withSpeedUnit(p: Protocol, unit: SpeedUnit): Protocol {
  if (p.modality === 'bike' || (p.speedUnit ?? 'kmh') === unit) return p
  return {
    ...p,
    speedUnit: unit,
    warmupTarget: roundSpeed(p.warmupTarget, unit),
    start: roundSpeed(p.start, unit),
    increment: Math.max(fromUnit(0.1, unit), roundSpeed(p.increment, unit)),
  }
}

/** Target of ramp step k (0 = first step after the warm-up). */
export function stepTarget(p: Protocol, k: number): Target {
  if (p.modality === 'bike') return { power: p.start + k * p.increment }
  if (p.modality === 'walk') {
    const gradeSteps = Math.floor((p.maxGrade ?? 12) / (p.grade ?? 1))
    const grade = Math.min((k + 1) * (p.grade ?? 1), p.maxGrade ?? 12)
    const speed = roundSpeed(p.start + Math.max(0, k + 1 - gradeSteps) * p.increment, p.speedUnit)
    return { speed, grade }
  }
  return { speed: roundSpeed(p.start + k * p.increment, p.speedUnit), ...(p.grade !== undefined ? { grade: p.grade } : {}) }
}

export function warmupTarget(p: Protocol): Target {
  if (p.modality === 'bike') return { power: p.warmupTarget }
  return { speed: p.warmupTarget, ...(p.modality === 'treadmill' ? { grade: p.grade } : p.modality === 'walk' ? { grade: 0 } : {}) }
}

export interface Stage {
  phase: 'warmup' | 'ramp'
  /** Ramp step number, from 1 (0 during the warm-up). */
  step: number
  target: Target
  next: Target
  /** Seconds left in this stage. */
  remaining: number
}

/** Where the test is at `elapsedSec` seconds from the start of the warm-up. */
export function stageAt(p: Protocol, elapsedSec: number): Stage {
  const e = Math.max(0, elapsedSec)
  if (e < p.warmupSec) {
    return { phase: 'warmup', step: 0, target: warmupTarget(p), next: stepTarget(p, 0), remaining: p.warmupSec - e }
  }
  const k = Math.floor((e - p.warmupSec) / p.stepSec)
  const remaining = p.stepSec - ((e - p.warmupSec) % p.stepSec)
  return { phase: 'ramp', step: k + 1, target: stepTarget(p, k), next: stepTarget(p, k + 1), remaining }
}

/** Speed / grade / power of the ramp at a moment of the test, or null during the warm-up. */
export function rampTargetAt(p: Protocol, elapsedSec: number): Target | null {
  const st = stageAt(p, elapsedSec)
  return st.phase === 'ramp' ? st.target : null
}

/** Expected ramp time (s) to reach the anchor, if there is one. */
export function expectedRampSec(p: Protocol): number | undefined {
  if (!p.anchor || p.increment <= 0) return undefined
  const steps = Math.max(1, Math.ceil((p.anchor - p.start) / p.increment))
  return steps * p.stepSec
}

/** Fixes values a user may have typed: positive numbers, steps of 2 min or less. */
export function sanitize(p: Protocol): Protocol {
  const pos = (x: number, fallback: number) => (Number.isFinite(x) && x > 0 ? x : fallback)
  return {
    ...p,
    warmupSec: Number.isFinite(p.warmupSec) && p.warmupSec >= 0 ? p.warmupSec : 0,
    warmupTarget: pos(p.warmupTarget, p.start),
    start: pos(p.start, 1),
    increment: pos(p.increment, 0.1),
    stepSec: clamp(pos(p.stepSec, 60), 30, MAX_STEP_SEC),
  }
}
