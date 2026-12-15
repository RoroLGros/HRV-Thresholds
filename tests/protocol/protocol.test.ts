import { describe, expect, it } from 'vitest'
import {
  expectedRampSec,
  formatDuration,
  MAX_STEP_SEC,
  parseDuration,
  sanitize,
  stageAt,
  stepTarget,
  suggestProtocol,
} from '../../src/protocol/protocol'

describe('durations', () => {
  it('reads mm:ss, h:mm:ss and plain minutes', () => {
    expect(parseDuration('25:00')).toBe(1500)
    expect(parseDuration(' 52:30 ')).toBe(3150)
    expect(parseDuration('1:02:30')).toBe(3750)
    expect(parseDuration('25')).toBe(1500)
    expect(parseDuration('abc')).toBeUndefined()
    expect(parseDuration('')).toBeUndefined()
    expect(parseDuration('0:00')).toBeUndefined()
  })

  it('formats back', () => {
    expect(formatDuration(1500)).toBe('25:00')
    expect(formatDuration(3750)).toBe('1:02:30')
  })
})

describe('protocol suggestion', () => {
  it('treadmill from a 25:00 5k matches the worked example (6.6 km/h, +0.4 per min)', () => {
    const p = suggestProtocol({ modality: 'treadmill', time5k: 1500 })!
    expect(p.start).toBe(6.6)
    expect(p.increment).toBe(0.4)
    expect(p.stepSec).toBe(60)
    expect(p.grade).toBe(1)
    expect(p.anchor).toBeCloseTo(11.04, 2)
    // anchor reached in about 11–12 min of ramp
    expect(expectedRampSec(p)! / 60).toBeGreaterThanOrEqual(10)
    expect(expectedRampSec(p)! / 60).toBeLessThanOrEqual(13)
  })

  it('uses the 10k time when there is no 5k', () => {
    const p = suggestProtocol({ modality: 'treadmill', time10k: 3000 })! // 12 km/h
    expect(p.anchor).toBeCloseTo(12 * 0.97, 6)
  })

  it('outdoor runs use 2-min steps of 0.6–0.8 km/h', () => {
    const p = suggestProtocol({ modality: 'outdoor', time5k: 1500 })!
    expect(p.stepSec).toBe(120)
    expect(p.increment).toBeGreaterThanOrEqual(0.6)
    expect(p.increment).toBeLessThanOrEqual(0.8)
  })

  it('bike with FTP 250 W: start ~120 W, +15 W per min (validated minimum)', () => {
    const p = suggestProtocol({ modality: 'bike', ftp: 250 })!
    expect(p.start).toBe(120)
    expect(p.increment).toBe(15)
    expect(p.warmupTarget).toBe(100)
  })

  it('bike: only beginners get a ramp gentler than 15 W/min', () => {
    expect(suggestProtocol({ modality: 'bike', ftp: 120 })!.increment).toBe(5)
    expect(suggestProtocol({ modality: 'bike', ftp: 500 })!.increment).toBe(20)
    expect(suggestProtocol({ modality: 'bike', weightKg: 60, level: 'untrained' })!.increment).toBe(10)
    expect(suggestProtocol({ modality: 'bike', weightKg: 60, level: 'trained' })!.increment).toBe(15)
  })

  it('bike without FTP needs weight and level', () => {
    expect(suggestProtocol({ modality: 'bike' })).toBeNull()
    const p = suggestProtocol({ modality: 'bike', weightKg: 80, level: 'recreational' })!
    expect(p.start).toBe(120)
    expect(p.increment).toBe(15)
  })

  it('runners need a 5k or 10k time', () => {
    expect(suggestProtocol({ modality: 'treadmill' })).toBeNull()
    expect(suggestProtocol({ modality: 'outdoor' })).toBeNull()
  })

  it('never suggests steps longer than 2 min', () => {
    for (const modality of ['treadmill', 'outdoor', 'bike', 'walk'] as const) {
      const p = suggestProtocol({ modality, time5k: 1500, ftp: 200 })!
      expect(p.stepSec).toBeLessThanOrEqual(MAX_STEP_SEC)
    }
  })
})

describe('stages', () => {
  const p = suggestProtocol({ modality: 'treadmill', time5k: 1500 })!

  it('starts with the warm-up', () => {
    const s = stageAt(p, 10)
    expect(s.phase).toBe('warmup')
    expect(s.target.speed).toBe(p.warmupTarget)
    expect(s.next.speed).toBe(6.6)
    expect(s.remaining).toBe(290)
  })

  it('then adds one increment per step', () => {
    expect(stageAt(p, 300)).toMatchObject({ phase: 'ramp', step: 1, target: { speed: 6.6, grade: 1 }, remaining: 60 })
    expect(stageAt(p, 300 + 60 * 5 + 20)).toMatchObject({ step: 6, target: { speed: 8.6 }, remaining: 40 })
  })

  it('walk: grade +1 % per step up to 12 %, then speed +0.3 km/h', () => {
    const w = suggestProtocol({ modality: 'walk' })!
    expect(stepTarget(w, 0)).toEqual({ speed: 5, grade: 1 })
    expect(stepTarget(w, 11)).toEqual({ speed: 5, grade: 12 })
    expect(stepTarget(w, 12)).toEqual({ speed: 5.3, grade: 12 })
    expect(stepTarget(w, 14)).toEqual({ speed: 5.9, grade: 12 })
  })

  it('bike targets are in watts', () => {
    const b = suggestProtocol({ modality: 'bike', ftp: 250 })!
    expect(stepTarget(b, 3)).toEqual({ power: 165 })
  })
})

describe('user edits', () => {
  it('caps steps at 2 min and replaces invalid values', () => {
    const p = suggestProtocol({ modality: 'treadmill', time5k: 1500 })!
    const s = sanitize({ ...p, stepSec: 180, increment: NaN, start: -1 })
    expect(s.stepSec).toBe(120)
    expect(s.increment).toBeGreaterThan(0)
    expect(s.start).toBeGreaterThan(0)
  })
})
