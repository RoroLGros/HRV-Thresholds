// Raw sensor data on this device, in its OWN database: a problem here can never
// touch the recordings (RR intervals) themselves.

import type { SensorData } from './sensorLog'

const STORE = 'sensors'

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('hrv-seuils-sensors', 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'id' })
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      tx.oncomplete = () => {
        db.close()
        resolve(req.result)
      }
      tx.onerror = tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}

export const saveSensors = (d: SensorData) => run('readwrite', (s) => s.put(d)).then(() => undefined)
export const getSensors = (id: string) => run<SensorData | undefined>('readonly', (s) => s.get(id))
export const deleteSensors = (id: string) => run('readwrite', (s) => s.delete(id)).then(() => undefined)
export const sensorIds = () => run('readonly', (s) => s.getAllKeys()).then((k) => k.map(String))
