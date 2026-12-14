// List of recordings saved on this device: analyse, download (RR .txt) or delete.

import { useEffect, useState } from 'react'
import { deleteSession, download, listSessions, stamp, type Session } from '../record/storage'
import { rrToText, timeBeats } from '../record/timing'
import { useT } from '../i18n'

const formatTime = (s: number) => {
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s - m * 60)).padStart(2, '0')}`
}

export function HistoryScreen({ onAnalyse }: { onAnalyse: (s: Session) => void }) {
  const t = useT()
  const [sessions, setSessions] = useState<Session[] | null>(null)

  const refresh = () => listSessions().then(setSessions, () => setSessions([]))
  useEffect(() => {
    void refresh()
  }, [])

  if (sessions === null) return null
  if (sessions.length === 0) return <p>{t('history.empty')}</p>

  return (
    <ul className="history">
      {sessions.map((s) => {
        const duration = (s.packets[s.packets.length - 1]?.at ?? 0) / 1000
        return (
          <li key={s.id}>
            <div>
              <strong>{s.name}</strong>
              <small>
                {formatTime(duration)}
                {!s.finished && <> · {t('history.interrupted')}</>}
              </small>
            </div>
            <div className="actions">
              <button onClick={() => onAnalyse(s)}>{t('record.analyse')}</button>
              <button onClick={() => download(`rr_${stamp(s.startedAt)}.txt`, rrToText(timeBeats(s.packets).beats))}>{t('history.download')}</button>
              <button
                className="danger"
                onClick={async () => {
                  if (!window.confirm(t('history.confirmDelete'))) return
                  await deleteSession(s.id)
                  void refresh()
                }}
              >
                {t('history.delete')}
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
