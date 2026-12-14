import { describe, expect, it } from 'vitest'
import { parseRRText, RRParseError } from '../../src/import/rrFile'

const many = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i))

describe('RR file reading', () => {
  it('one value per line in ms (Kubios / Elite HRV style)', () => {
    const r = parseRRText(many(30, (i) => String(800 + i)).join('\n'))
    expect(r.unit).toBe('ms')
    expect(r.rr[0]).toBe(800)
    expect(r.rr).toHaveLength(30)
  })

  it('values in seconds are converted to ms', () => {
    const r = parseRRText(many(30, () => '0.812').join('\r\n'))
    expect(r.unit).toBe('s')
    expect(r.rr[0]).toBeCloseTo(812, 6)
  })

  it('Polar Sensor Logger format (header, semicolons, timestamp column)', () => {
    const text = ['Phone timestamp;RR-interval [ms]', ...many(30, (i) => `2026-12-14T10:00:${String(i).padStart(2, '0')}.000;${700 + i}`)].join('\n')
    const r = parseRRText(text)
    expect(r.rr[0]).toBe(700)
    expect(r.rr).toHaveLength(30)
  })

  it('all values on a single comma-separated line', () => {
    const r = parseRRText(many(40, () => '650').join(','))
    expect(r.rr).toHaveLength(40)
  })

  it('CSV with header, picks the RR column', () => {
    const text = ['time,hr,rr', ...many(30, (i) => `${i},75,${790 + i}`)].join('\n')
    expect(parseRRText(text).rr[0]).toBe(790)
  })

  it('decimal comma with semicolons', () => {
    const text = many(30, (i) => `${i};0,${700 + i}`).join('\n')
    const r = parseRRText(text)
    expect(r.unit).toBe('s')
    expect(r.rr[0]).toBeCloseTo(700, 6)
  })

  it('counts unreadable lines instead of failing', () => {
    const r = parseRRText([...many(30, () => '800'), 'oops', '900'].join('\n'))
    expect(r.skipped).toBe(1)
    expect(r.rr).toHaveLength(31)
  })

  it('rejects files without RR data', () => {
    expect(() => parseRRText('')).toThrow(RRParseError)
    expect(() => parseRRText('hello\nworld')).toThrow(RRParseError)
  })
})
