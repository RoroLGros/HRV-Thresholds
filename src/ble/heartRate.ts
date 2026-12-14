// Decoding the standard Bluetooth "Heart Rate Measurement" characteristic (0x2A37).
// The Polar H10 (and most chest straps) send one notification per second with:
//   - heart rate (bpm)
//   - skin contact status (is the strap touching the skin properly?)
//   - 0 to several RR intervals, in units of 1/1024 s
// Spec: Bluetooth SIG, Heart Rate Service 1.0.

export type SkinContact = 'ok' | 'lost' | 'unknown'

export interface HeartRateMeasurement {
  hr: number
  contact: SkinContact
  /** RR intervals in ms (may be empty). */
  rr: number[]
}

export function parseHeartRateMeasurement(data: DataView): HeartRateMeasurement {
  const flags = data.getUint8(0)
  const hr16 = (flags & 0x01) !== 0
  const contactSupported = (flags & 0x04) !== 0
  const contactDetected = (flags & 0x02) !== 0
  const energyPresent = (flags & 0x08) !== 0
  const rrPresent = (flags & 0x10) !== 0

  let offset = 1
  const hr = hr16 ? data.getUint16(offset, true) : data.getUint8(offset)
  offset += hr16 ? 2 : 1
  if (energyPresent) offset += 2

  const rr: number[] = []
  if (rrPresent) {
    for (; offset + 1 < data.byteLength; offset += 2) {
      rr.push((data.getUint16(offset, true) * 1000) / 1024)
    }
  }

  return {
    hr,
    contact: contactSupported ? (contactDetected ? 'ok' : 'lost') : 'unknown',
    rr,
  }
}
