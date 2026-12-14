// Shows at a glance whether the H10 is connected and sending good data.
//   🟢 connected, skin contact OK, data arriving
//   🟠 connecting / reconnecting / poor contact / no data for a few seconds
//   ⚪ disconnected      🔴 Bluetooth not available in this browser

import { useEffect, useState } from 'react'
import { h10, type H10State } from '../ble/h10'
import { useT, type MessageKey } from '../i18n'

/** No data for this long = the strap has gone silent. */
const STALE_MS = 3000

type Level = 'good' | 'warn' | 'off' | 'error'

function describe(s: H10State, now: number): { level: Level; message: MessageKey } {
  switch (s.status) {
    case 'unsupported':
      return { level: 'error', message: 'ble.unsupported' }
    case 'disconnected':
      return { level: 'off', message: s.error === 'reconnect_failed' ? 'ble.lost' : 'ble.disconnected' }
    case 'connecting':
      return { level: 'warn', message: 'ble.connecting' }
    case 'reconnecting':
      return { level: 'warn', message: 'ble.reconnecting' }
    case 'connected':
      if (s.lastDataAt === null || now - s.lastDataAt > STALE_MS) return { level: 'warn', message: 'ble.noData' }
      if (s.contact === 'lost') return { level: 'warn', message: 'ble.noContact' }
      return { level: 'good', message: 'ble.connected' }
  }
}

export function ConnectionBadge() {
  const t = useT()
  const [state, setState] = useState<H10State>(h10.getState())
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => h10.subscribe(setState), [])
  // Re-check every second so "no data" appears even when nothing is received.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const { level, message } = describe(state, now)
  const connected = state.status === 'connected' || state.status === 'reconnecting'

  return (
    <section className={`badge badge-${level}`} aria-live="polite">
      <span className="dot" aria-hidden />
      <div className="badge-text">
        <strong>{t(message)}</strong>
        {state.status === 'connected' && (
          <small>
            {state.deviceName}
            {state.hr !== null && level === 'good' && <> · {state.hr} bpm</>}
            {state.battery !== null && (
              <>
                {' '}· {t('ble.battery')} {state.battery} %
              </>
            )}
          </small>
        )}
        {state.status === 'unsupported' && <small>{t('ble.unsupportedHelp')}</small>}
        {state.status === 'disconnected' && <small>{t('ble.howTo')}</small>}
        {level === 'warn' && state.contact === 'lost' && <small>{t('ble.contactHelp')}</small>}
      </div>
      {state.status !== 'unsupported' &&
        (connected ? (
          <button onClick={() => h10.disconnect()}>{t('ble.disconnect')}</button>
        ) : (
          <button onClick={() => h10.connect()} disabled={state.status === 'connecting'}>
            {t('ble.connect')}
          </button>
        ))}
    </section>
  )
}
