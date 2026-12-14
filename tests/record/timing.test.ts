import { describe, expect, it } from 'vitest'
import { timeBeats, missedBeatTimes, rrToText, type Packet } from '../../src/record/timing'
import { rng } from '../helpers/synthetic'

/** Simulates H10 notifications: ~1 packet/s, latency 20–80 ms. */
function simulate(rrs: number[], opts: { burstEvery?: number; dropPackets?: number[]; seed?: number } = {}) {
  const r = rng(opts.seed ?? 5)
  const packets: Packet[] = []
  let t = 0
  let pending: number[] = []
  let nextSend = 1000
  let index = 0
  for (const rr of rrs) {
    t += rr
    pending.push(rr)
    if (t >= nextSend) {
      const latency = 20 + 60 * r.uniform()
      const burst = opts.burstEvery && index % opts.burstEvery === 0 ? 1000 + 2000 * r.uniform() : 0
      // Packets can arrive late, but never before the previous one (BLE keeps the order).
      const at = Math.max(t + latency + burst, (packets[packets.length - 1]?.at ?? 0) + 1)
      if (!opts.dropPackets?.includes(index)) packets.push({ rr: pending, at })
      pending = []
      nextSend += 1000
      index++
    }
  }
  return packets
}

const steady = (n: number, rr = 500) => Array.from({ length: n }, (_, i) => rr + (i % 3) * 4)

describe('beat timing from Bluetooth packets', () => {
  it('times beats close to their real time', () => {
    const rrs = steady(600)
    const { beats, gaps } = timeBeats(simulate(rrs))
    expect(gaps).toHaveLength(0)
    let real = 0
    rrs.forEach((rr, i) => {
      real += rr
      expect(Math.abs(beats[i].t - real / 1000)).toBeLessThan(0.1)
    })
  })

  it('does not report lost beats when the OS delivers packets in bursts', () => {
    const packets = simulate(steady(900), { burstEvery: 10 })
    const { gaps, beats } = timeBeats(packets)
    expect(gaps).toHaveLength(0)
    expect(beats).toHaveLength(packets.reduce((n, p) => n + p.rr.length, 0))
  })

  it('detects lost packets and estimates the missing beats', () => {
    const { gaps } = timeBeats(simulate(steady(900), { dropPackets: [100, 200, 201] }))
    expect(gaps).toHaveLength(2)
    expect(gaps[0].missedBeats).toBe(2) // 1 s of beats at ~500 ms
    expect(gaps[1].missedBeats).toBe(4) // 2 s
    expect(Math.abs(gaps[0].t - 100)).toBeLessThan(2)
  })

  it('keeps later beats at the right time after a gap', () => {
    const rrs = steady(900)
    const { beats, gaps } = timeBeats(simulate(rrs, { dropPackets: [100] }))
    // Real time of the last beat received = sum of all RR up to it, lost ones included.
    const received = beats.length + gaps[0].missedBeats
    const real = rrs.slice(0, received).reduce((a, b) => a + b) / 1000
    expect(Math.abs(beats[beats.length - 1].t - real)).toBeLessThan(0.15)
  })

  it('converts gaps into artifact times and RR into a text file', () => {
    expect(missedBeatTimes([{ t: 10, durationSec: 1, missedBeats: 2 }])).toHaveLength(2)
    expect(rrToText([{ t: 0.8, rr: 800 }, { t: 1.61, rr: 810.5 }])).toBe('800.0\n810.5\n')
  })
})
