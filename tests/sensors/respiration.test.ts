import { describe, expect, it } from 'vitest'
import { rng } from '../../src/core/demo'
import type { Beat, WindowResult } from '../../src/core'
import { breathingThreshold, respirationInput, respirationSeries } from '../../src/sensors/analyse'
import { aliasOf, respirationAt, type Respiration } from '../../src/sensors/respiration'
import { SensorLog } from '../../src/sensors/sensorLog'

/** Simulated strap. `breath` = size of the breathing signals (1 = normal, 0 = none).
 *  `walk` = walking instead of running: strong sway, and a double of the step rate of that size (mg). */
function simulate({ sec = 40, hr = 180, cadence = 165, resp = 42, breath = 1, walk = 0, seed = 1 }) {
  const r = rng(seed)
  const log = new SensorLog(0)
  const wave = (perMin: number, t: number) => Math.sin((2 * Math.PI * perMin * t) / 60)
  const beats: Beat[] = []
  for (let t = 0.2; t < sec; ) {
    const rr = 60000 / hr + (cadence ? 1.5 * wave(cadence, t) : 0) + breath * 1.2 * wave(resp, t) + 0.5 * r.normal()
    t += rr / 1000
    beats.push({ t, rr })
  }
  const CLOCK = 123456 // strap clock, unrelated to the phone's
  for (let end = 1; end <= sec; end++) {
    const acc: number[] = []
    for (let i = 1; i <= 50; i++) {
      const t = end - 1 + i / 50
      const steps = walk
        ? 150 * wave(cadence, t) + 90 * wave(cadence / 2, t) + walk * wave(2 * cadence, t)
        : cadence ? 400 * wave(cadence, t) + 150 * wave(cadence / 2, t) : 0
      acc.push(steps + 15 * r.normal(), 0.5 * steps + breath * 20 * wave(resp, t) + 15 * r.normal(), 1000 + breath * 12 * wave(resp, t) + 15 * r.normal())
    }
    const ecg: number[] = []
    for (let i = 1; i <= 130; i++) {
      const t = end - 1 + i / 130
      const beat = beats.find((b) => Math.abs(b.t - t) < 0.03)
      const size = 900 + breath * 60 * wave(resp, t) + (cadence ? 60 * wave(cadence, t) : 0)
      ecg.push((beat ? size * (1 - Math.abs(beat.t - t) / 0.03) : 0) + 10 * r.normal())
    }
    const late = end * 1000 + 100 + 300 * r.uniform()
    log.add({ kind: 'acc', sensorMs: CLOCK + end * 1000, values: Int16Array.from(acc) }, late, 50)
    log.add({ kind: 'ecg', sensorMs: CLOCK + end * 1000, values: Int16Array.from(ecg) }, late, 50)
  }
  return { data: log.data('x'), beats, log }
}
const last = (o: Parameters<typeof simulate>[0]) => {
  const { data, beats } = simulate(o)
  return respirationAt(respirationInput(data, beats), 39)
}

describe('breathing rate', () => {
  it('knows the false rate made by the steps', () => {
    expect(aliasOf(165, 181)).toBe(16)
  })

  it('finds breathing while running, not the false step rate', () => {
    for (const [resp, hr, cadence] of [[42, 180, 165], [30, 150, 160], [55, 186, 168], [35, 172, 158]]) {
      const r = last({ resp, hr, cadence })
      expect(Math.abs(r.cadence! - cadence)).toBeLessThanOrEqual(3)
      expect(r.rate).not.toBeNull()
      expect(Math.abs(r.rate! - resp)).toBeLessThan(2)
    }
  })

  it('does not take the sway of walking for breathing', () => {
    // Steps at 94/min, sway at 47/min; the double of the steps is weaker, then stronger.
    for (const [cadence, walk] of [[94, 90], [72, 170]]) {
      const still = last({ hr: 104, cadence, walk, breath: 0 })
      expect(Math.abs(still.cadence! - cadence)).toBeLessThanOrEqual(3)
      expect(still.rate === null || Math.abs(still.rate - cadence / 2) > 4).toBe(true)
      const r = last({ hr: 104, cadence, walk, resp: 14, breath: 3 })
      expect(Math.abs(r.rate! - 14)).toBeLessThan(2)
    }
  })

  it('works without steps (bike)', () => {
    const r = last({ resp: 28, hr: 140, cadence: 0 })
    expect(r.cadence).toBeNull()
    expect(Math.abs(r.rate! - 28)).toBeLessThan(2)
  })

  it('usually gives no number when there is no breathing signal', () => {
    const wrong = Array.from({ length: 20 }, (_, i) => last({ breath: 0, seed: i + 1 }).rate).filter((x) => x !== null)
    expect(wrong.length).toBeLessThanOrEqual(2)
  })

  it('gives no number without the accelerometer', () => {
    const { data, beats } = simulate({})
    const noAcc = { ...data, acc: { frames: [], values: new Int16Array() } }
    expect(respirationSeries(noAcc, beats).every((r) => r.rate === null)).toBe(true)
  })

  it('reads the same from the recent part of the log (live)', () => {
    const { log, beats } = simulate({ sec: 90 })
    expect(Math.abs(respirationAt(respirationInput(log.since(54000), beats), 89).rate! - 42)).toBeLessThan(2)
  })
})

describe('second threshold from breathing', () => {
  // 25 min; breathing climbs slowly, then faster from minute 18. HR = 120 + 2.8/min.
  const windows = Array.from({ length: 280 }, (_, i) => ({ t: 60 + 5 * i, hr: 120 + (2.8 * (60 + 5 * i)) / 60 }) as WindowResult)
  const curve = (f: (min: number) => number | null): Respiration[] => Array.from({ length: 145 }, (_, i) => ({ t: 15 + 10 * i, rate: f((15 + 10 * i) / 60), cadence: null }))

  it('finds where breathing speeds up', () => {
    const r = rng(4)
    const found = breathingThreshold(curve((m) => 28 + 0.4 * m + 3 * Math.max(0, m - 18) + r.normal()), windows, 300)
    expect(typeof found).toBe('object')
    if (typeof found === 'object') expect(Math.abs(found.t / 60 - 18)).toBeLessThan(2.5)
  })

  it('refuses when data are missing or flat', () => {
    expect(breathingThreshold(curve((m) => (m % 1 < 0.6 ? null : 30 + m)), windows, 300)).toBe('fewData')
    expect(breathingThreshold(curve(() => 30), windows, 300)).toBe('noRise')
  })
})
