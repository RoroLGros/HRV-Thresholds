// Who is being tested: choose, add, rename or delete a person.

import { useState, type FormEvent } from 'react'
import { deleteSession, listSessions, newSessionId } from '../record/storage'
import { isRecording } from '../record/useRecording'
import { DEFAULT_USER, ownerOf, profileKey, type User } from '../record/users'
import { useT } from '../i18n'

export function UserBar({ users, currentId, onUsers, onSwitch }: { users: User[]; currentId: string; onUsers: (u: User[]) => void; onSwitch: (id: string) => void }) {
  const t = useT()
  const [editing, setEditing] = useState<'add' | 'rename' | null>(null)
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')

  function open(mode: 'add' | 'rename') {
    setMessage(isRecording() ? t('user.busy') : '')
    if (isRecording()) return
    setName(mode === 'rename' ? (users.find((u) => u.id === currentId)?.name ?? '') : '')
    setEditing(mode)
  }

  function switchTo(id: string) {
    setMessage(isRecording() ? t('user.busy') : '')
    if (!isRecording()) onSwitch(id)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) return
    if (users.some((u) => u.name.toLowerCase() === clean.toLowerCase() && (editing === 'add' || u.id !== currentId))) {
      setMessage(t('user.duplicate'))
      return
    }
    if (editing === 'rename') onUsers(users.map((u) => (u.id === currentId ? { ...u, name: clean } : u)))
    else {
      const id = newSessionId()
      onUsers([...users, { id, name: clean }])
      switchTo(id)
    }
    setMessage('')
    setEditing(null)
  }

  async function remove() {
    const theirs = (await listSessions()).filter((s) => ownerOf(s) === currentId)
    if (isRecording() || !window.confirm(`${t('user.confirmDelete')} ${theirs.length}`)) return
    for (const s of theirs) await deleteSession(s.id)
    localStorage.removeItem(profileKey(currentId))
    onUsers(users.filter((u) => u.id !== currentId))
    onSwitch(DEFAULT_USER)
    setEditing(null)
  }

  return (
    <div className="user-bar">
      {editing ? (
        <form onSubmit={submit}>
          <label className="field">
            {t(editing === 'add' ? 'user.newName' : 'user.name')}
            <input value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="actions">
            <button className="primary" disabled={!name.trim()}>{t('user.save')}</button>
            <button type="button" onClick={() => setEditing(null)}>{t('user.cancel')}</button>
            {editing === 'rename' && currentId !== DEFAULT_USER && (
              <button type="button" className="danger" onClick={() => void remove()}>{t('user.delete')}</button>
            )}
          </div>
        </form>
      ) : (
        <div className="user-row">
          <label>
            {t('user.label')}
            <select value={currentId} onChange={(e) => switchTo(e.target.value)}>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name || t('user.me')}</option>
              ))}
            </select>
          </label>
          <button onClick={() => open('rename')}>{t('user.edit')}</button>
          <button onClick={() => open('add')}>＋ {t('user.add')}</button>
        </div>
      )}
      {message && <small role="alert">{message}</small>}
    </div>
  )
}
