// Saves recordings in the browser (IndexedDB), on this device only:
// nothing is sent to the internet. Sessions are auto-saved during recording,
// so closing the page by mistake does not lose the data.

import type { Packet } from './timing'

export interface Session {
  id: string
  name: string
  /** Date.now() when data started being kept. */
  startedAt: number
  /** Date.now() of the last save. */
  updatedAt: number
  finished: boolean
  packets: Packet[]
}

const DB_NAME = 'hrv-seuils'
const STORE = 'sessions'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export const saveSession = (s: Session) => run('readwrite', (st) => st.put(s)).then(() => undefined)
export const getSession = (id: string) => run<Session | undefined>('readonly', (st) => st.get(id))
export const deleteSession = (id: string) => run('readwrite', (st) => st.delete(id)).then(() => undefined)
export const listSessions = () =>
  run<Session[]>('readonly', (st) => st.getAll()).then((all) => all.sort((a, b) => b.startedAt - a.startedAt))

export function newSessionId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Starts a file download in the browser. */
export function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** e.g. "2026-12-14_17h05" for file names. */
export function stamp(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}`
}
