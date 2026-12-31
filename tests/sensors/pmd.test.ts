import { describe, expect, it } from 'vitest'
import { parsePmdFrame } from '../../src/ble/pmd'

const frame = (type: number, frameType: number, ms: number, bytes: number[]) => {
  const v = new DataView(new ArrayBuffer(10 + bytes.length))
  v.setUint8(0, type)
  v.setBigUint64(1, BigInt(ms) * 1_000_000n, true)
  v.setUint8(9, frameType)
  bytes.forEach((b, i) => v.setUint8(10 + i, b))
  return v
}

describe('H10 sensor frames', () => {
  it('reads ECG samples, including negative ones', () => {
    const f = parsePmdFrame(frame(0, 0, 5000, [0x68, 0, 0, 0x9c, 0xff, 0xff]))!
    expect(f).toMatchObject({ kind: 'ecg', sensorMs: 5000 })
    expect([...f.values]).toEqual([104, -100])
  })
  it('reads accelerometer samples', () => {
    const f = parsePmdFrame(frame(2, 1, 1, [0x48, 0xff, 0xe4, 0xff, 0xb5, 0x03]))!
    expect(f.kind).toBe('acc')
    expect([...f.values]).toEqual([-184, -28, 949])
  })
  it('ignores what it does not know', () => {
    expect(parsePmdFrame(frame(9, 0, 1, [1, 2, 3]))).toBeNull()
    expect(parsePmdFrame(new DataView(new ArrayBuffer(4)))).toBeNull()
  })
})
