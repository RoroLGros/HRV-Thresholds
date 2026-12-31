// Pieces shared by the free recording and the guided test screens.

import { useContext, useState, type ReactNode } from 'react'
import { breathingOn, setBreathingOn, type useRecording, type Zone } from '../record/useRecording'
import type { Session } from '../record/storage'
import { formatTime } from './format'
import { LangContext, useT, type MessageKey } from '../i18n'

type Rec = ReturnType<typeof useRecording>

const ZONE_TEXT: Record<Zone, MessageKey> = { below1: 'record.zoneBelow1', between: 'record.zoneBetween', above2: 'record.zoneAbove2' }

export function Stats({ r }: { r: Rec }) {
  const t = useT()
  return (
    <div className={r.breathing === undefined ? 'stats' : 'stats stats-4'}>
      <div>
        <span className="stat-value">{r.ble.hr ?? '—'}</span>
        <span className="stat-label">bpm</span>
      </div>
      {r.breathing !== undefined && (
        <div>
          <span className="stat-value">{r.breathing === null ? '—' : Math.round(r.breathing)}</span>
          <span className="stat-label">{t('resp.perMin')}</span>
        </div>
      )}
      <div>
        <span className="stat-value">{r.timed?.beats.length ?? 0}</span>
        <span className="stat-label">{t('record.beats')}</span>
      </div>
      <div>
        <span className="stat-value">{r.lost}</span>
        <span className="stat-label">{t('record.lost')}</span>
      </div>
    </div>
  )
}

export function LiveSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const t = useT()
  return (
    <label className="switch">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      {t('record.liveOption')}
    </label>
  )
}

/** Shown before the start: the sensors cannot be added in the middle of a recording. */
export function BreathingSwitch() {
  const t = useT()
  const [on, setOn] = useState(breathingOn)
  return (
    <div>
      <label className="switch">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setBreathingOn(e.target.checked)
            setOn(e.target.checked)
          }}
        />
        {t('resp.option')}
      </label>
      <small className="hint">{t('resp.optionHint')}</small>
    </div>
  )
}

export function LiveBox({ r }: { r: Rec }) {
  const t = useT()
  const lang = useContext(LangContext)
  const nf = new Intl.NumberFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return (
    <div className="live" aria-live="polite">
      {r.live ? (
        <>
          <span className="tile-label">DFA-α1 ({t('record.last2min')})</span>
          <span className="live-value">{nf.format(r.live.alpha1)}</span>
          {r.zone && <span>{t(ZONE_TEXT[r.zone])}</span>}
          {r.live.artifactPct > 5 && <small>⚠️ {t('record.liveArtifacts')}</small>}
        </>
      ) : (
        <span className="hint">{t('record.liveWaiting')}</span>
      )}
    </div>
  )
}

export function DoneView({ r, onAnalyse, onNew, children }: { r: Rec; onAnalyse: (s: Session) => void; onNew: () => void; children?: ReactNode }) {
  const t = useT()
  const s = r.current()
  return (
    <div className="record">
      <h2>{t('record.done')}</h2>
      {children}
      <p>
        {formatTime(r.elapsed)} · {r.timed?.beats.length ?? 0} {t('record.beats')} · {r.lost} {t('record.lost')}
      </p>
      <p className="hint">{t('record.savedHint')}</p>
      <div className="actions">
        {s && <button className="primary" onClick={() => onAnalyse(s)}>{t('record.analyse')}</button>}
        <button onClick={onNew}>{t('record.new')}</button>
      </div>
    </div>
  )
}
