// Reading RR interval files exported by other apps.
//
// Handles the common text formats without asking the user anything:
//  - one value per line (Kubios .txt, Elite HRV, HRV Logger...)
//  - all values on one line, separated by commas/spaces
//  - tables with a header (Polar Sensor Logger: "Phone timestamp;RR-interval [ms]", CSV...)
//  - milliseconds or seconds (detected automatically), decimal comma or point

export interface ParsedRR {
  /** RR intervals in ms. */
  rr: number[]
  unit: 'ms' | 's'
  /** Lines that could not be read (headers excluded). */
  skipped: number
}

export class RRParseError extends Error {}

const DELIMITERS = [';', '\t', ','] as const

function toNumber(raw: string, decimalComma: boolean): number {
  const s = raw.trim().replace(/^"|"$/g, '')
  return Number(decimalComma ? s.replace(',', '.') : s)
}

export function parseRRText(text: string): ParsedRR {
  let lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
  if (lines.length === 0) throw new RRParseError('empty')

  // Everything on one (or very few) line(s): split it into one value per line.
  if (lines.length <= 2 && lines.some((l) => l.split(/[,;\s]+/).length > 20)) {
    lines = lines.flatMap((l) => l.split(/[,;\s]+/)).filter(Boolean)
  }

  // Pick the delimiter used consistently in the first lines (none = single column).
  const sample = lines.slice(0, 20)
  const delimiter = DELIMITERS.find((d) => sample.filter((l) => l.includes(d)).length >= sample.length * 0.8)
  const decimalComma = delimiter !== undefined && delimiter !== ','
  const rows = lines.map((l) => (delimiter ? l.split(delimiter) : [l]))

  // Header: a first row containing letters. Prefer a column named like "RR" / "IBI" / "interval".
  let column = -1
  let start = 0
  if (/[a-zA-Z]/.test(lines[0])) {
    start = 1
    column = rows[0].findIndex((h) => /\brr\b|rr[-_ ]?interval|\bibi\b|interval/i.test(h))
  }
  if (column === -1) {
    // Otherwise: the last column that is numeric in most data rows.
    const width = Math.max(...rows.slice(start, start + 20).map((r) => r.length))
    for (let c = width - 1; c >= 0; c--) {
      const data = rows.slice(start, start + 20)
      const ok = data.filter((r) => Number.isFinite(toNumber(r[c] ?? '', decimalComma))).length
      if (ok >= data.length * 0.8) {
        column = c
        break
      }
    }
  }
  if (column === -1) throw new RRParseError('no_column')

  const values: number[] = []
  let skipped = 0
  for (const r of rows.slice(start)) {
    const v = toNumber(r[column] ?? '', decimalComma)
    if (Number.isFinite(v) && v > 0) values.push(v)
    else skipped++
  }
  if (values.length < 10) throw new RRParseError('too_few')

  const sorted = [...values].sort((a, b) => a - b)
  const median = sorted[sorted.length >> 1]
  const unit = median < 10 ? 's' : 'ms'
  return { rr: unit === 's' ? values.map((v) => v * 1000) : values, unit, skipped }
}
