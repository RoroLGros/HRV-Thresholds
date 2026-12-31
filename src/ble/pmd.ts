// Polar's own Bluetooth service ("PMD") on the H10: raw chest ECG and accelerometer.
// The standard heart rate service only gives RR intervals, which are not enough to measure
// breathing while running (docs/decisions.md).
//
// Commands and frame layout follow an open-source H10 reader (kieranabrennan/dont-hold-your-breath,
// PolarH10.py) and Polar's product page for rates and units. The 50 Hz and stop commands are
// deduced from the same layout, NOT read in Polar's specification: if 50 Hz is refused, the
// 200 Hz command used by that reader is sent instead.

export const PMD_SERVICE = 'fb005c80-02e7-f387-1cad-8acd2d8df0c8'
export const PMD_CONTROL = 'fb005c81-02e7-f387-1cad-8acd2d8df0c8'
export const PMD_DATA = 'fb005c82-02e7-f387-1cad-8acd2d8df0c8'

export const ECG_HZ = 130
export const START_ECG = Uint8Array.of(0x02, 0x00, 0x00, 0x01, 0x82, 0x00, 0x01, 0x01, 0x0e, 0x00)
/** Accelerometer, 16 bits, ±8 g. */
export const startAcc = (hz: 50 | 200) => Uint8Array.of(0x02, 0x02, 0x00, 0x01, hz, 0x00, 0x01, 0x01, 0x10, 0x00, 0x02, 0x01, 0x08, 0x00)
export const STOP_ECG = Uint8Array.of(0x03, 0x00)
export const STOP_ACC = Uint8Array.of(0x03, 0x02)

export interface SensorFrame {
  kind: 'ecg' | 'acc'
  /** Strap clock (ms) at the LAST sample. */
  sensorMs: number
  /** ECG: µV. Accelerometer: x, y, z, x, y, z… in mg. */
  values: Int16Array
}

const clamp16 = (v: number) => Math.max(-32768, Math.min(32767, v))

/** Returns null for any frame this app does not know how to read. */
export function parsePmdFrame(data: DataView): SensorFrame | null {
  if (data.byteLength < 10) return null
  const type = data.getUint8(0)
  const frameType = data.getUint8(9)
  const sensorMs = Number(data.getBigUint64(1, true) / 1000n) / 1000
  if (type === 0 && frameType === 0) {
    const n = Math.floor((data.byteLength - 10) / 3)
    const values = new Int16Array(n)
    for (let i = 0; i < n; i++) {
      const o = 10 + 3 * i
      values[i] = clamp16(data.getUint16(o, true) + data.getInt8(o + 2) * 65536)
    }
    return n ? { kind: 'ecg', sensorMs, values } : null
  }
  if (type === 2 && frameType === 1) {
    const n = Math.floor((data.byteLength - 10) / 6) * 3
    const values = new Int16Array(n)
    for (let i = 0; i < n; i++) values[i] = data.getInt16(10 + 2 * i, true)
    return n ? { kind: 'acc', sensorMs, values } : null
  }
  return null
}
