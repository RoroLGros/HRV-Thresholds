// Recording engine shared by the free recording and the guided test:
// strap data → Recorder, screen kept on, auto-save every 10 s, optional live alpha1.

import { useEffect, useRef, useState } from 'react'
import { h10, type H10State } from '../ble/h10'
import { liveAlpha1, HRVT1_ALPHA, HRVT2_ALPHA, type LiveValue } from '../core'
import { Recorder } from './recorder'
import { keepScreenOn } from './wakeLock'
import { currentUserId } from './users'
import { correctArtifacts } from '../core'
import { respirationInput } from '../sensors/analyse'
import { RESP_WINDOW_SEC, respirationAt } from '../sensors/respiration'
import { SensorLog } from '../sensors/sensorLog'
import { saveSensors } from '../sensors/sensorStorage'
import { newSessionId, saveSession, stamp, type Session, type TestInfo } from './storage'

export type Zone = 'below1' | 'between' | 'above2'
/** Breathing measurement (ECG + accelerometer): on unless switched off. */
const BREATHING_PREF = 'hrv-seuils.breathing'
export const breathingOn = () => localStorage.getItem(BREATHING_PREF) !== '0'
export const setBreathingOn = (on: boolean) => localStorage.setItem(BREATHING_PREF, on ? '1' : '0')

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
  const [log, setLog] = useState<SensorLog | null>(null)
  /** Last breathing rates (null = not clear), newest last. */
  const [breaths, setBreaths] = useState<(number | null)[]>([])
  const lastBreathAt = useRef(0)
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

    const sensors = breathingOn() ? new SensorLog(r.startedAt) : null
    setLog(sensors)
    setBreaths([])
    lastBreathAt.current = 0
    const unsubscribeSensors = h10.onSensor((frame, at, accHz) => sensors?.add(frame, at, accHz))
    if (sensors) h10.startSensors()
    const storeSensors = () => {
      if (sensors && !sensors.empty) void saveSensors(sensors.data(s.id)).catch(() => undefined)
    }
    const sensorSave = setInterval(storeSensors, 60000)

    const unsubscribe = h10.onBeats((rr, at) => r.add(rr, at))
    const releaseScreen = keepScreenOn()
    const tick = setInterval(() => setNow(Date.now()), 250)
    const autosave = setInterval(() => save(s, r, false), 10000)
    active = true
    cleanup.current = () => {
      active = false
      unsubscribe()
      unsubscribeSensors()
      clearInterval(sensorSave)
      if (sensors) h10.stopSensors()
      storeSensors()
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

  // Breathing every 5 s, on the last 30 s.
  useEffect(() => {
    if (phase !== 'recording' || !log || log.empty || !lastBeat || now - lastBreathAt.current < 5000) return
    lastBreathAt.current = now
    const recent = log.since((lastBeat.t - RESP_WINDOW_SEC - 5) * 1000)
    const beats = correctArtifacts(timed!.beats.filter((b) => b.t > lastBeat.t - RESP_WINDOW_SEC - 30)).beats
    const { rate } = respirationAt(respirationInput(recent, beats), lastBeat.t)
    setBreaths((prev) => [...prev.slice(-4), rate])
  }, [now, phase, log, lastBeat, timed])
  // Shown when at least 3 of the last 5 values are clear (their median).
  const clear = breaths.filter((b) => b !== null).sort((a, b) => a - b)
  const breathing = clear.length >= 3 ? clear[clear.length >> 1] : null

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
    /** Breaths per minute; null = not clear yet, undefined = not measured. */
    breathing: log && ble.sensors !== 'unavailable' ? breathing : undefined,
    zone,
    start,
    stop,
    resetLive,
    /** The session as it is now, with all packets (for the analysis). */
    current: (): Session | null => (session ? { ...session, packets: rec?.packets ?? session.packets, finished: phase === 'done' } : null),
  }
}
