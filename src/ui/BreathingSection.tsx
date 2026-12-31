// Breathing rate of a recording, and what it says about HRVT2 (experimental).

import { useEffect, useMemo, useState } from 'react'
import { correctArtifacts, type Threshold, type WindowResult } from '../core'
import type { Session } from '../record/storage'
import { timeBeats } from '../record/timing'
import { AGREE_BPM, breathingThreshold, respirationSeries } from '../sensors/analyse'
import type { SensorData } from '../sensors/sensorLog'
import { getSensors } from '../sensors/sensorStorage'
import { useT } from '../i18n'
import { Alpha1Chart } from './charts/Alpha1Chart'
import { formatTime } from './format'

export function BreathingSection({ session, windows, hrvt2 }: { session: Session; windows: WindowResult[]; hrvt2: Threshold | null }) {
  const t = useT()
  const [data, setData] = useState<SensorData | null>(null)
  useEffect(() => {
    let stale = false
    getSensors(session.id).then(
      (d) => !stale && setData(d ?? null),
      () => undefined,
    )
    return () => {
      stale = true
    }
  }, [session.id])

  const series = useMemo(() => (data ? respirationSeries(data, correctArtifacts(timeBeats(session.packets).beats).beats) : null), [data, session])
  const points = useMemo(
    () =>
      (series ?? []).flatMap((r) =>
        r.rate === null
          ? []
          : [{ x: r.t, y: r.rate, inFit: true, tooltip: [`${Math.round(r.rate)} ${t('resp.perMin')}`, formatTime(r.t), ...(r.cadence ? [`${r.cadence} ${t('resp.steps')}`] : [])] }],
      ),
    [series, t],
  )
  if (!series) return null

  const protocol = session.test?.protocol
  const found = protocol ? breathingThreshold(series, windows, protocol.warmupSec) : null
  const clear = Math.round((100 * points.length) / Math.max(1, series.length))

  return (
    <section>
      <h3>{t('resp.title')}</h3>
      <p className="note">🧪 {t('resp.experimental')}</p>
      {points.length > 1 && <Alpha1Chart title={t('resp.chart')} xLabel={t('chart.time')} yLabel={t('resp.perMin')} points={points} formatX={formatTime} />}
      <p className="hint">
        {t('resp.clear')} {clear} %
      </p>
      {typeof found === 'string' && <p className="hint">{t(`resp.issue.${found}`)}</p>}
      {found && typeof found !== 'string' && (
        <>
          <p>
            {t('resp.threshold')} <strong>≈ {Math.round(found.hr)} bpm</strong> ({t('analyse.at')} {formatTime(found.t)}, {Math.round(found.rate)} {t('resp.perMin')}).
          </p>
          <p className="hint">{t(!hrvt2 ? 'resp.noHrvt2' : Math.abs(hrvt2.hr - found.hr) <= AGREE_BPM ? 'resp.agree' : 'resp.disagree')}</p>
        </>
      )}
    </section>
  )
}
