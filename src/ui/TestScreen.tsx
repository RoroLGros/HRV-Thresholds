// "Test" tab: choose a guided threshold test or a free recording.

import { useState } from 'react'
import type { Session } from '../record/storage'
import { useT } from '../i18n'
import { GuidedTest } from './GuidedTest'
import { RecordScreen } from './RecordScreen'

export function TestScreen({ onAnalyse }: { onAnalyse: (s: Session) => void }) {
  const t = useT()
  const [mode, setMode] = useState<'choose' | 'guided' | 'free'>('choose')

  if (mode === 'guided') return <GuidedTest onAnalyse={onAnalyse} onBack={() => setMode('choose')} />
  if (mode === 'free') return <RecordScreen onAnalyse={onAnalyse} onBack={() => setMode('choose')} />

  return (
    <div className="record choose">
      <button className="card" onClick={() => setMode('guided')}>
        <strong>{t('test.guided')}</strong>
        <span>{t('test.guidedHint')}</span>
      </button>
      <button className="card" onClick={() => setMode('free')}>
        <strong>{t('test.free')}</strong>
        <span>{t('test.freeHint')}</span>
      </button>
    </div>
  )
}
