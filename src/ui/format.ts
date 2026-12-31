// Formatting helpers and preference keys shared by the recording screens.

import { useContext } from 'react'
import { toUnit, type Protocol, type SpeedUnit, type Target } from '../protocol/protocol'
import type { ThresholdFlag } from '../core'
import { LangContext, type MessageKey } from '../i18n'

export const LIVE_PREF = 'hrv-seuils.liveAlpha1'

/** Unit of the treadmill, chosen on the protocol screen. */
export const SPEED_UNIT_KEY = 'hrv-seuils.speedUnit'
/** Unit used to show every test on the Analyse and Compare screens. */
const ANALYSE_UNIT_KEY = 'hrv-seuils.analyseUnit'

/** Analyse screen unit: the person's choice there, else their treadmill's unit, else km/h. */
export const loadAnalyseUnit = (): SpeedUnit =>
  (localStorage.getItem(ANALYSE_UNIT_KEY) ?? localStorage.getItem(SPEED_UNIT_KEY)) === 'mph' ? 'mph' : 'kmh'

export const saveAnalyseUnit = (unit: SpeedUnit) => localStorage.setItem(ANALYSE_UNIT_KEY, unit)

export const FLAG_MESSAGES: Record<ThresholdFlag, MessageKey> = {
  too_few_windows: 'flag.too_few_windows',
  starts_low: 'flag.starts_low',
  never_reached_hrvt2: 'flag.never_reached_hrvt2',
  hrvt2_extrapolated: 'flag.hrvt2_extrapolated',
  no_decline: 'flag.no_decline',
  poor_fit: 'flag.poor_fit',
  high_artifacts: 'flag.high_artifacts',
  manual_bounds: 'flag.manual_bounds',
}

export const UNIT_LABEL: Record<SpeedUnit, string> = { kmh: 'km/h', mph: 'mph' }

export const formatTime = (s: number) => {
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s - m * 60)).padStart(2, '0')}`
}

/** Number formats for targets (km/h or mph, W, %) in the current language. */
export function useUnits() {
  const lang = useContext(LangContext)
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA'
  const n1 = new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const n0 = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 })
  const speed = (kmh: number, unit: SpeedUnit = 'kmh') => `${n1.format(toUnit(kmh, unit))} ${UNIT_LABEL[unit]}`
  const value = (p: Protocol, v: number) => (p.modality === 'bike' ? `${n0.format(v)} W` : speed(v, p.speedUnit))
  const target = (x: Target, unit?: SpeedUnit) =>
    [x.power !== undefined && `${n0.format(x.power)} W`, x.speed !== undefined && speed(x.speed, unit), x.grade !== undefined && `${n0.format(x.grade)} %`]
      .filter(Boolean)
      .join(' · ')
  return { n1, n0, value, target, speed }
}
