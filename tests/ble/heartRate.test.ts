import { describe, expect, it } from 'vitest'
import { parseHeartRateMeasurement } from '../../src/ble/heartRate'

const view = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer)

describe('Heart Rate Measurement decoding', () => {
  it('reads a typical Polar H10 packet: HR + contact OK + 2 RR intervals', () => {
    // flags 0x16 = RR present (0x10) + contact supported (0x04) + contact detected (0x02)
    // HR 150 bpm, RR 410/1024 s and 420/1024 s (little endian)
    const m = parseHeartRateMeasurement(view([0x16, 150, 410 & 0xff, 410 >> 8, 420 & 0xff, 420 >> 8]))
    expect(m.hr).toBe(150)
    expect(m.contact).toBe('ok')
    expect(m.rr[0]).toBeCloseTo(400.39, 2)
    expect(m.rr[1]).toBeCloseTo(410.16, 2)
  })

  it('detects lost skin contact', () => {
    expect(parseHeartRateMeasurement(view([0x04, 0])).contact).toBe('lost')
  })

  it('handles 16-bit heart rate and energy expended fields', () => {
    // flags: HR uint16 (0x01) + energy (0x08) + RR (0x10)
    const m = parseHeartRateMeasurement(view([0x19, 0x2c, 0x01, 0x10, 0x00, 0x00, 0x04]))
    expect(m.hr).toBe(300)
    expect(m.contact).toBe('unknown')
    expect(m.rr).toEqual([1000])
  })

  it('returns no RR when none are sent', () => {
    expect(parseHeartRateMeasurement(view([0x06, 72])).rr).toEqual([])
  })
})
