// List of recordings saved on this device: analyse, compare, download (RR .txt) or delete.

import { useEffect, useMemo, useState } from 'react'
import { copyText, deleteSession, exportFile, listSessions, saveSession, stamp, type Session } from '../record/storage'
import { rrToText, timeBeats } from '../record/timing'
import { MAX_COMPARED } from '../record/compare'
import { ownerOf, type User } from '../record/users'
import { useT } from '../i18n'
import { getSensors, sensorIds } from '../sensors/sensorStorage'
import { CompareView } from './CompareView'

const formatTime = (s: number) => {
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s - m * 60)).padStart(2, '0')}`
}

export function HistoryScreen({ userId, users, onAnalyse }: { userId: string; users: User[]; onAnalyse: (s: Session) => void }) {
  const t = useT()
  const [sessions, setSessions] = useState<Session[] | null>(null)
  const [message, setMessage] = useState<{ id: string; text: string } | null>(null)

  const [picked, setPicked] = useState<string[]>([])
  const [withSensors, setWithSensors] = useState<string[]>([])
  const [comparing, setComparing] = useState(false)
  const chosen = useMemo(() => (sessions ?? []).filter((s) => picked.includes(s.id)), [sessions, picked])

  const refresh = () => listSessions().then((all) => setSessions(all.filter((s) => ownerOf(s) === userId)), () => setSessions([]))
  useEffect(() => {
    void refresh()
    void sensorIds().then(setWithSensors, () => undefined)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the parent remounts this screen for each person
  }, [])

  // Everything needed to check the breathing method: beats with arrival times, protocol, raw sensors.
  async function exportSensors(s: Session) {
    const d = await getSensors(s.id)
    if (!d) return
    const stream = (x: typeof d.ecg) => ({ frames: x.frames, values: Array.from(x.values) })
    const all = { version: 1, startedAt: s.startedAt, protocol: s.test?.protocol, packets: s.packets, accHz: d.accHz, ecg: stream(d.ecg), acc: stream(d.acc) }
    await exportFile(`capteurs_${stamp(s.startedAt)}.txt`, JSON.stringify(all))
  }

  if (sessions === null) return null
  if (sessions.length === 0) return <p>{t('history.empty')}</p>

  if (comparing) return <CompareView sessions={chosen} onBack={() => setComparing(false)} />

  return (
    <>
    {sessions.length > 1 && (
      <div className="compare-bar">
        <p className="hint">{t('compare.pick')}</p>
        <button className="primary" disabled={chosen.length < 2} onClick={() => setComparing(true)}>
          {t('compare.button')} ({chosen.length})
        </button>
      </div>
    )}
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
            {sessions.length > 1 && (
              <label className="switch">
                <input
                  type="checkbox"
                  checked={picked.includes(s.id)}
                  disabled={!picked.includes(s.id) && picked.length >= MAX_COMPARED}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((id) => id !== s.id))}
                />
                {t('compare.select')}
              </label>
            )}
            {users.length > 1 && s.finished && (
              <label className="field">
                {t('user.belongsTo')}
                <select
                  value={userId}
                  onChange={async (e) => {
                    await saveSession({ ...s, userId: e.target.value })
                    setPicked((ids) => ids.filter((id) => id !== s.id))
                    void refresh()
                  }}
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>{u.name || t('user.me')}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="actions">
              <button onClick={() => onAnalyse(s)}>{t('record.analyse')}</button>
              <button onClick={() => void exportFile(`rr_${stamp(s.startedAt)}.txt`, rrToText(timeBeats(s.packets).beats))}>
                {t('history.download')}
              </button>
              {withSensors.includes(s.id) && <button onClick={() => void exportSensors(s)}>{t('resp.export')}</button>}
              <button
                onClick={async () => {
                  const ok = await copyText(rrToText(timeBeats(s.packets).beats))
                  setMessage({ id: s.id, text: t(ok ? 'history.copied' : 'history.copyFailed') })
                }}
              >
                {t('history.copy')}
              </button>
              <button
                className="danger"
                onClick={async () => {
                  if (!window.confirm(t('history.confirmDelete'))) return
                  await deleteSession(s.id)
                  setPicked((ids) => ids.filter((id) => id !== s.id))
                  void refresh()
                }}
              >
                {t('history.delete')}
              </button>
            </div>
            {message?.id === s.id && <small role="status">{message.text}</small>}
          </li>
        )
      })}
    </ul>
    </>
  )
}
