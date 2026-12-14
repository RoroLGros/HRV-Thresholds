// Formatting helpers and preference keys shared by the recording screens.

import { useContext } from 'react'
import type { Protocol, Target } from '../protocol/protocol'
import { LangContext } from '../i18n'

export const LIVE_PREF = 'hrv-seuils.liveAlpha1'

export const formatTime = (s: number) => {
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s - m * 60)).padStart(2, '0')}`
}

/** Number formats for targets (km/h, W, %) in the current language. */
export function useUnits() {
  const lang = useContext(LangContext)
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA'
  const n1 = new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const n0 = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 })
  const value = (p: Protocol, v: number) => (p.modality === 'bike' ? `${n0.format(v)} W` : `${n1.format(v)} km/h`)
  const target = (x: Target) =>
    [x.power !== undefined && `${n0.format(x.power)} W`, x.speed !== undefined && `${n1.format(x.speed)} km/h`, x.grade !== undefined && `${n0.format(x.grade)} %`]
      .filter(Boolean)
      .join(' · ')
  return { n1, n0, value, target }
}
