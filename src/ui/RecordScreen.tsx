// Recording with the Polar H10: timer, heart rate, lost beats, optional live alpha1.
// Data are auto-saved on the device every 10 s.

import { useContext, useEffect, useRef, useState } from 'react'
import { h10, type H10State } from '../ble/h10'
import { liveAlpha1, HRVT1_ALPHA, HRVT2_ALPHA, type LiveValue } from '../core'
import { Recorder } from '../record/recorder'
import { keepScreenOn, isWakeLockSupported } from '../record/wakeLock'
import { newSessionId, saveSession, stamp, type Session } from '../record/storage'
import { LangContext, useT, type MessageKey } from '../i18n'

type Zone = 'below1' | 'between' | 'above2'
const zoneOf = (a: number): Zone => (a >= HRVT1_ALPHA ? 'below1' : a >= HRVT2_ALPHA ? 'between' : 'above2')
const ZONE_TEXT: Record<Zone, MessageKey> = { below1: 'record.zoneBelow1', between: 'record.zoneBetween', above2: 'record.zoneAbove2' }

const LIVE_PREF = 'hrv-seuils.liveAlpha1'
const formatTime = (s: number) => {
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s - m * 60)).padStart(2, '0')}`
}

export function RecordScreen({ onAnalyse }: { onAnalyse: (s: Session) => void }) {
  const t = useT()
  const lang = useContext(LangContext)
  const [ble, setBle] = useState<H10State>(h10.getState())
  const [phase, setPhase] = useState<'idle' | 'recording' | 'done'>('idle')
  const [now, setNow] = useState(() => Date.now())
  const [showLive, setShowLive] = useState(() => localStorage.getItem(LIVE_PREF) === '1')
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

  function start() {
    const startTime = Date.now()
    const r = new Recorder(startTime, ble.connectedAt)
    const s: Session = {
      id: newSessionId(),
      name: `${t('record.sessionName')} ${stamp(r.startedAt).replace('_', ' ')}`,
      startedAt: r.startedAt,
      updatedAt: startTime,
      finished: false,
      packets: r.packets,
    }
    setRec(r)
    setSession(s)
    setLive(null)
    setZone(null)
    pendingZone.current = null
    lastLiveAt.current = 0

    const unsubscribe = h10.onBeats((rr, at) => r.add(rr, at))
    const releaseScreen = keepScreenOn()
    const tick = setInterval(() => setNow(Date.now()), 1000)
    const autosave = setInterval(() => save(s, r, false), 10000)
    cleanup.current = () => {
      unsubscribe()
      releaseScreen()
      clearInterval(tick)
      clearInterval(autosave)
    }
    setPhase('recording')
  }

  function stop() {
    if (!window.confirm(t('record.confirmStop'))) return
    cleanup.current?.()
    cleanup.current = null
    if (session && rec) save(session, rec, true)
    setNow(Date.now())
    setPhase('done')
  }

  function toggleLive(on: boolean) {
    if (on) lastLiveAt.current = 0
    setShowLive(on)
    localStorage.setItem(LIVE_PREF, on ? '1' : '0')
  }

  // Live alpha1 every 5 s (only computed if the option is on).
  const timed = rec ? rec.timed() : null
  const lastBeat = timed?.beats[timed.beats.length - 1]
  useEffect(() => {
    if (phase !== 'recording' || !showLive || !lastBeat || now - lastLiveAt.current < 5000) return
    lastLiveAt.current = now
    const v = liveAlpha1(timed!.beats, lastBeat.t)
    setLive(v)
    if (!v) return
    // The zone only changes after 2 windows in a row (one ectopic beat can cause a false dip).
    const z = zoneOf(v.alpha1)
    const p = pendingZone.current
    pendingZone.current = p && p.zone === z ? { zone: z, count: p.count + 1 } : { zone: z, count: 1 }
    if (pendingZone.current.count >= 2 || zone === null) setZone(z)
  }, [now, phase, showLive, lastBeat, timed, zone])

  const settling = rec?.settling(now) ?? false
  const elapsed = rec && !settling ? (now - rec.startedAt) / 1000 : 0
  const lost = timed?.gaps.reduce((n, g) => n + g.missedBeats, 0) ?? 0
  const connected = ble.status === 'connected'
  const nf = new Intl.NumberFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  if (phase === 'done' && session) {
    const s = { ...session, packets: rec?.packets ?? session.packets, finished: true }
    return (
      <div className="record">
        <h2>{t('record.done')}</h2>
        <p>
          {formatTime(elapsed)} · {timed?.beats.length ?? 0} {t('record.beats')} · {lost} {t('record.lost')}
        </p>
        <p className="hint">{t('record.savedHint')}</p>
        <div className="actions">
          <button className="primary" onClick={() => onAnalyse(s)}>{t('record.analyse')}</button>
          <button onClick={() => setPhase('idle')}>{t('record.new')}</button>
        </div>
      </div>
    )
  }

  return (
    <div className="record">
      <p className="hint">{t('record.guidedSoon')}</p>

      {phase === 'idle' && (
        <>
          {!connected && <p className="note">⚠️ {t('record.connectFirst')}</p>}
          <label className="switch">
            <input type="checkbox" checked={showLive} onChange={(e) => toggleLive(e.target.checked)} />
            {t('record.liveOption')}
          </label>
          <button className="primary big" disabled={!connected} onClick={start}>
            {t('record.start')}
          </button>
          <p className="hint">{t('record.screenOn')}</p>
        </>
      )}

      {phase === 'recording' && (
        <>
          {settling ? (
            <p className="big-number">
              {t('record.settling')} {Math.ceil(((rec?.startedAt ?? now) - now) / 1000)} s
            </p>
          ) : (
            <p className="big-number" aria-live="off">{formatTime(elapsed)}</p>
          )}

          <div className="stats">
            <div>
              <span className="stat-value">{ble.hr ?? '—'}</span>
              <span className="stat-label">bpm</span>
            </div>
            <div>
              <span className="stat-value">{timed?.beats.length ?? 0}</span>
              <span className="stat-label">{t('record.beats')}</span>
            </div>
            <div>
              <span className="stat-value">{lost}</span>
              <span className="stat-label">{t('record.lost')}</span>
            </div>
          </div>

          {/* Can be switched on or off at any time: alpha1 uses everything recorded so far. */}
          <label className="switch">
            <input type="checkbox" checked={showLive} onChange={(e) => toggleLive(e.target.checked)} />
            {t('record.liveOption')}
          </label>

          {showLive && (
            <div className="live" aria-live="polite">
              {live ? (
                <>
                  <span className="tile-label">DFA-α1 ({t('record.last2min')})</span>
                  <span className="live-value">{nf.format(live.alpha1)}</span>
                  {zone && <span>{t(ZONE_TEXT[zone])}</span>}
                  {live.artifactPct > 5 && <small>⚠️ {t('record.liveArtifacts')}</small>}
                </>
              ) : (
                <span className="hint">{t('record.liveWaiting')}</span>
              )}
            </div>
          )}

          {!connected && <p className="note">⚠️ {t('record.stripLost')}</p>}
          {!isWakeLockSupported() && <p className="note">⚠️ {t('record.noWakeLock')}</p>}

          <button className="danger big" onClick={stop}>
            {t('record.stop')}
          </button>
        </>
      )}
    </div>
  )
}
