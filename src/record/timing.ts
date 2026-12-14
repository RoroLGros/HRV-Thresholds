// Turning Bluetooth packets into timed beats, and detecting LOST packets.
//
// The H10 sends about one packet per second, each with 0–3 RR intervals.
// Two things go wrong on phones/browsers:
//  1. BURSTS: the OS sometimes holds packets for 1–3 s and delivers them together.
//     No beat is lost, the packets are just late.
//  2. LOST packets: the RR intervals inside them never arrive (missed beats).
//
// Idea (same as CardioTrace, Castillo-Aguilar et al. 2026):
//   offset = arrival time − cumulative sum of RR received so far
// A burst raises the offset only briefly; a lost packet raises it PERMANENTLY
// (the missing RR are no longer in the sum). So we look at the lowest offset over
// the next 15 s: if that floor rises by more than 0.3 s, packets were lost.

import type { Beat } from '../core/artifacts'

export interface Packet {
  rr: number[]
  /** Arrival time in ms since the start of the recording. */
  at: number
}

export interface Gap {
  /** Time (s) where the gap starts. */
  t: number
  durationSec: number
  /** Estimated number of beats lost. */
  missedBeats: number
}

export interface TimedBeats {
  beats: Beat[]
  gaps: Gap[]
}

const LOOKAHEAD_MS = 15000
const GAP_THRESHOLD_MS = 300
/** A gap is only reported once at least this much data follows it (end of a recording = unsure). */
const CONFIRM_MS = 5000

export function timeBeats(packets: readonly Packet[]): TimedBeats {
  const n = packets.length
  if (n === 0) return { beats: [], gaps: [] }

  // Offset of each packet: arrival − cumulative RR at its last beat.
  const offsets: number[] = []
  let cum = 0
  for (const p of packets) {
    for (const rr of p.rr) cum += rr
    offsets.push(p.at - cum)
  }

  // Floor of the offset over the next 15 s (bursts only raise it, so they vanish here).
  const floor = offsets.map((o, i) => {
    let m = o
    for (let j = i + 1; j < n && packets[j].at <= packets[i].at + LOOKAHEAD_MS; j++) m = Math.min(m, offsets[j])
    return m
  })

  const beats: Beat[] = []
  const gaps: Gap[] = []
  let baseline = floor[0]
  let sumRR = 0
  cum = 0
  const lastAt = packets[n - 1].at
  for (let i = 0; i < n; i++) {
    const confirmed = lastAt - packets[i].at >= CONFIRM_MS
    if (confirmed && floor[i] - baseline > GAP_THRESHOLD_MS) {
      const d = floor[i] - baseline
      const meanRR = beats.length ? sumRR / beats.length : 800
      gaps.push({ t: (cum + baseline) / 1000, durationSec: d / 1000, missedBeats: Math.max(1, Math.round(d / meanRR)) })
      baseline = floor[i]
    } else if (confirmed && floor[i] < baseline) {
      baseline = floor[i] // latency got shorter: follow it (a few ms, never a whole beat)
    }
    for (const rr of packets[i].rr) {
      cum += rr
      sumRR += rr
      beats.push({ t: (cum + baseline) / 1000, rr })
    }
  }
  return { beats, gaps }
}

/** One artifact time per beat lost in each gap (used for the artifact %). */
export function missedBeatTimes(gaps: readonly Gap[]): number[] {
  return gaps.flatMap((g) => Array.from({ length: g.missedBeats }, (_, k) => g.t + (k + 1) * (g.durationSec / (g.missedBeats + 1))))
}

/** RR intervals as text, one per line in ms: readable by Kubios, FatMaxxer and this app. */
export function rrToText(beats: readonly Beat[]): string {
  return beats.map((b) => b.rr.toFixed(1)).join('\n') + '\n'
}
