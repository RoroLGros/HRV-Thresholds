// Free recording with the Polar H10 (everyday runs, or any protocol run by someone else):
// timer, heart rate, lost beats, optional live alpha1. Auto-saved every 10 s.

import { useState } from 'react'
import { useRecording } from '../record/useRecording'
import { isWakeLockSupported } from '../record/wakeLock'
import type { Session } from '../record/storage'
import { useT } from '../i18n'
import { BreathingSwitch, DoneView, LiveBox, LiveSwitch, Stats } from './recordParts'
import { formatTime, LIVE_PREF } from './format'

export function RecordScreen({ onAnalyse, onBack }: { onAnalyse: (s: Session) => void; onBack: () => void }) {
  const t = useT()
  const [showLive, setShowLive] = useState(() => localStorage.getItem(LIVE_PREF) === '1')
  const r = useRecording(showLive)

  function toggleLive(on: boolean) {
    if (on) r.resetLive()
    setShowLive(on)
    localStorage.setItem(LIVE_PREF, on ? '1' : '0')
  }

  if (r.phase === 'done') {
    return <DoneView r={r} onAnalyse={onAnalyse} onNew={() => r.setPhase('idle')} />
  }

  return (
    <div className="record">
      {r.phase === 'idle' && (
        <>
          <button className="link back" onClick={onBack}>← {t('test.back')}</button>
          <h2>{t('test.free')}</h2>
          <p className="hint">{t('test.freeHint')}</p>
          {!r.connected && <p className="note">⚠️ {t('record.connectFirst')}</p>}
          <LiveSwitch on={showLive} onChange={toggleLive} />
          <BreathingSwitch />
          <button className="primary big" disabled={!r.connected} onClick={() => r.start(t('record.sessionName'))}>
            {t('record.start')}
          </button>
          <p className="hint">{t('record.screenOn')}</p>
        </>
      )}

      {r.phase === 'recording' && (
        <>
          {r.settling ? (
            <p className="big-number">
              {t('record.settling')} {r.settleLeft} s
            </p>
          ) : (
            <p className="big-number" aria-live="off">{formatTime(r.elapsed)}</p>
          )}
          <Stats r={r} />
          {/* Can be switched on or off at any time: alpha1 uses everything recorded so far. */}
          <LiveSwitch on={showLive} onChange={toggleLive} />
          {showLive && <LiveBox r={r} />}
          {!r.connected && <p className="note">⚠️ {t('record.stripLost')}</p>}
          {!isWakeLockSupported() && <p className="note">⚠️ {t('record.noWakeLock')}</p>}
          <button className="danger big" onClick={() => window.confirm(t('record.confirmStop')) && r.stop()}>
            {t('record.stop')}
          </button>
        </>
      )}
    </div>
  )
}
