// Recording engine shared by the free recording and the guided test:
// strap data → Recorder, screen kept on, auto-save every 10 s, optional live alpha1.

import { useEffect, useRef, useState } from 'react'
import { h10, type H10State } from '../ble/h10'
import { liveAlpha1, HRVT1_ALPHA, HRVT2_ALPHA, type LiveValue } from '../core'
import { Recorder } from './recorder'
import { keepScreenOn } from './wakeLock'
import { currentUserId } from './users'
import { newSessionId, saveSession, stamp, type Session, type TestInfo } from './storage'

export type Zone = 'below1' | 'between' | 'above2'
const zoneOf = (a: number): Zone => (a >= HRVT1_ALPHA ? 'below1' : a >= HRVT2_ALPHA ? 'between' : 'above2')

/** True while a recording is running (switching person would close it). */
let active = false
export const isRecording = () => active

export function useRecording(liveOn: boolean) {
  const [ble, setBle] = useState<H10State>(h10.getState())
  const [phase, setPhase] = useState<'idle' | 'recording' | 'done'>('idle')
  const [now, setNow] = useState(() => Date.now())
  const [live, setLive] = useState<LiveValue | null>(null)
  const [zone, setZone] = useState<Zone | null>(null)
  const [rec, setRec] = useState<Recorder | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const cleanup = useRef<(() => void) | null>(null)
  const lastLiveAt = useRef(0)
  const pendingZone = useRef<{ zone: Zone; count: number } | null>(null)

  useEffect(() => h10.subscribe(setBle), [])
  useEffect(() => () => cleanup.current?.(), [])

  // Warn before closing the page during a recording.
  useEffect(() => {
    if (phase !== 'recording') return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [phase])

  function save(s: Session, r: Recorder, finished: boolean) {
    void saveSession({ ...s, packets: [...r.packets], updatedAt: Date.now(), finished })
  }

  function start(namePrefix: string, test?: TestInfo) {
    const startTime = Date.now()
    const r = new Recorder(startTime, ble.connectedAt)
    const s: Session = {
      id: newSessionId(),
      name: `${namePrefix} ${stamp(r.startedAt).replace('_', ' ')}`,
      userId: currentUserId(),
      startedAt: r.startedAt,
      updatedAt: startTime,
      finished: false,
      packets: r.packets,
      ...(test ? { test } : {}),
    }
    setRec(r)
    setSession(s)
    setLive(null)
    setZone(null)
    setNow(startTime)
    pendingZone.current = null
    lastLiveAt.current = 0

    const unsubscribe = h10.onBeats((rr, at) => r.add(rr, at))
    const releaseScreen = keepScreenOn()
    const tick = setInterval(() => setNow(Date.now()), 250)
    const autosave = setInterval(() => save(s, r, false), 10000)
    active = true
    cleanup.current = () => {
      active = false
      unsubscribe()
      releaseScreen()
      clearInterval(tick)
      clearInterval(autosave)
    }
    setPhase('recording')
  }

  function stop() {
    cleanup.current?.()
    cleanup.current = null
    if (session && rec) save(session, rec, true)
    setNow(Date.now())
    setPhase('done')
  }

  function resetLive() {
    lastLiveAt.current = 0
  }

  // Live alpha1 every 5 s (only computed when asked for).
  const timed = rec ? rec.timed() : null
  const lastBeat = timed?.beats[timed.beats.length - 1]
  useEffect(() => {
    if (phase !== 'recording' || !liveOn || !lastBeat || now - lastLiveAt.current < 5000) return
    lastLiveAt.current = now
    const v = liveAlpha1(timed!.beats, lastBeat.t)
    setLive(v)
    if (!v) return
    // The zone only changes after 2 windows in a row (one ectopic beat can cause a false dip).
    const z = zoneOf(v.alpha1)
    const p = pendingZone.current
    pendingZone.current = p && p.zone === z ? { zone: z, count: p.count + 1 } : { zone: z, count: 1 }
    if (pendingZone.current.count >= 2 || zone === null) setZone(z)
  }, [now, phase, liveOn, lastBeat, timed, zone])

  const settling = rec?.settling(now) ?? false
  const elapsed = rec && !settling ? (now - rec.startedAt) / 1000 : 0

  return {
    ble,
    connected: ble.status === 'connected',
    phase,
    setPhase,
    now,
    rec,
    session,
    timed,
    settling,
    settleLeft: rec ? Math.ceil((rec.startedAt - now) / 1000) : 0,
    elapsed,
    lost: timed?.gaps.reduce((n, g) => n + g.missedBeats, 0) ?? 0,
    live,
    zone,
    start,
    stop,
    resetLive,
    /** The session as it is now, with all packets (for the analysis). */
    current: (): Session | null => (session ? { ...session, packets: rec?.packets ?? session.packets, finished: phase === 'done' } : null),
  }
}
