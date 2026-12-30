// "Analyse" screen: import an RR file (or try the simulated example),
// see the alpha1 curves, the suggested HRVT1/HRVT2, and adjust the fitted segment.

import { useContext, useMemo, useState, type DragEvent } from 'react'
import { analyseBeats, analyseRR, findThresholds, HRVT1_ALPHA, HRVT2_ALPHA, WARN_ARTIFACT_PCT, type Analysis, type ThresholdFlag } from '../core'
import { syntheticRamp } from '../core/demo'
import { parseRRText, RRParseError } from '../import/rrFile'
import { missedBeatTimes, timeBeats } from '../record/timing'
import type { Session, TestInfo } from '../record/storage'
import { stageAt, type SpeedUnit } from '../protocol/protocol'
import { LangContext, useT, type MessageKey } from '../i18n'
import { Alpha1Chart, type ChartPoint } from './charts/Alpha1Chart'
import { ANALYSE_UNIT_KEY, loadAnalyseUnit, UNIT_LABEL, useUnits } from './format'

interface Loaded {
  name: string
  simulated: boolean
  analysis: Analysis
  /** Guided test settings, if the recording comes from one. */
  test?: TestInfo
}

const formatTime = (s: number) => {
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.round(s - m * 60)).padStart(2, '0')}`
}

const FLAG_MESSAGES: Record<ThresholdFlag, MessageKey> = {
  too_few_windows: 'flag.too_few_windows',
  starts_low: 'flag.starts_low',
  never_reached_hrvt2: 'flag.never_reached_hrvt2',
  hrvt2_extrapolated: 'flag.hrvt2_extrapolated',
  no_decline: 'flag.no_decline',
  poor_fit: 'flag.poor_fit',
  high_artifacts: 'flag.high_artifacts',
  manual_bounds: 'flag.manual_bounds',
}

export function AnalyseScreen({ session }: { session?: Session | null }) {
  const t = useT()
  const lang = useContext(LangContext)
  const nf = (digits: number) => new Intl.NumberFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', { maximumFractionDigits: digits, minimumFractionDigits: digits })

  // A recording opened from the Record or History screen (the parent gives this
  // component a new `key` for each session, so this initial value is recomputed).
  const [loaded, setLoaded] = useState<Loaded | null>(() => {
    if (!session) return null
    const { beats, gaps } = timeBeats(session.packets)
    return { name: session.name, simulated: false, analysis: analyseBeats(beats, {}, missedBeatTimes(gaps)), test: session.test }
  })
  const units = useUnits()
  const [speedUnit, setSpeedUnit] = useState<SpeedUnit>(loadAnalyseUnit)
  const [error, setError] = useState<MessageKey | null>(null)
  const [bounds, setBounds] = useState<{ startT: number; endT: number } | null>(null)

  function load(name: string, rr: number[], simulated: boolean) {
    setBounds(null)
    setError(null)
    setLoaded({ name, simulated, analysis: analyseRR(rr) })
  }


  async function readFile(file: File) {
    try {
      load(file.name, parseRRText(await file.text()).rr, false)
    } catch (e) {
      setLoaded(null)
      setError(e instanceof RRParseError ? 'analyse.errorFormat' : 'analyse.errorRead')
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    const f = e.dataTransfer.files[0]
    if (f) void readFile(f)
  }

  const windows = loaded?.analysis.windows ?? []
  const th = useMemo(
    () => (loaded ? (bounds ? findThresholds(loaded.analysis.windows, { bounds }) : loaded.analysis.thresholds) : null),
    [loaded, bounds],
  )

  const inFit = (tt: number) => !!th?.segment && tt >= th.segment.startT && tt <= th.segment.endT
  const valid = windows.filter((w) => Number.isFinite(w.alpha1))
  const tooltip = (w: (typeof windows)[number]) => [
    `α1 ${nf(2).format(w.alpha1)}`,
    `${Math.round(w.hr)} bpm · ${formatTime(w.t)}`,
    `${t('analyse.artifacts')} ${nf(1).format(w.artifactPct)} %`,
  ]
  const hrPoints: ChartPoint[] = valid.map((w) => ({ x: w.hr, y: w.alpha1, inFit: inFit(w.t), tooltip: tooltip(w) }))
  const timePoints: ChartPoint[] = valid.map((w) => ({ x: w.t, y: w.alpha1, inFit: inFit(w.t), tooltip: tooltip(w) }))

  function changeUnit(unit: SpeedUnit) {
    localStorage.setItem(ANALYSE_UNIT_KEY, unit)
    setSpeedUnit(unit)
  }
  const hasSpeed = !!loaded?.test && loaded.test.protocol.modality !== 'bike'
  const testUnit = loaded?.test?.protocol.speedUnit ?? 'kmh'

  // Speed / power of the ramp at the moment of a threshold (guided tests only).
  const rampAt = (tt: number) => {
    if (!loaded?.test) return null
    const st = stageAt(loaded.test.protocol, tt)
    return st.phase === 'ramp' ? units.target(st.target, speedUnit) : null
  }
  const cautions = loaded?.test?.cautions ?? []
  const blocked = cautions.includes('rhythm')

  const segHr = th?.segment ? valid.filter((w) => inFit(w.t)).map((w) => w.hr) : []
  const tMin = valid[0]?.t ?? 0
  const tMax = valid[valid.length - 1]?.t ?? 0

  return (
    <div className="analyse">
      {!loaded && (
        <>
          <p>{t('analyse.intro')}</p>
          <label className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
            <input type="file" accept=".txt,.csv,.tsv,text/plain,text/csv" onChange={(e) => e.target.files?.[0] && void readFile(e.target.files[0])} />
            <strong>{t('analyse.choose')}</strong>
            <small>{t('analyse.formats')}</small>
          </label>
          <button onClick={() => load(t('analyse.demoName'), syntheticRamp(), true)}>{t('analyse.demo')}</button>
          {error && <p className="error">⚠️ {t(error)}</p>}
        </>
      )}

      {loaded && th && (
        <>
          <div className="file-row">
            <div>
              <strong>{loaded.name}</strong>
              <small>
                {formatTime(loaded.analysis.durationSec)} · {t('analyse.artifacts')} {nf(1).format(loaded.analysis.artifactPct)} %
              </small>
            </div>
            <button onClick={() => setLoaded(null)}>{t('analyse.other')}</button>
          </div>
          {loaded.simulated && <p className="note">ℹ️ {t('analyse.simulatedNote')}</p>}
          {cautions.includes('notValidated') && <p className="note">⚠️ {t('caution.notValidated')}</p>}
          {cautions.includes('fatigue') && <p className="note">⚠️ {t('caution.fatigue')}</p>}

          {blocked ? (
            <p className="note">⛔ {t('caution.rhythm')}</p>
          ) : (
          <>

          <section className="results" aria-label={t('analyse.results')}>
            <div className="tile">
              <span className="tile-label">HRVT1 · α1 = {nf(2).format(HRVT1_ALPHA)}</span>
              <span className="tile-value">{th.hrvt1 ? `${Math.round(th.hrvt1.hr)} bpm` : '—'}</span>
              {th.hrvt1 && <small>{t('analyse.at')} {formatTime(th.hrvt1.t)} · {t('analyse.provisional')}</small>}
              {th.hrvt1 && rampAt(th.hrvt1.t) && <small>{t('analyse.ramp')} ≈ {rampAt(th.hrvt1.t)}</small>}
            </div>
            <div className="tile">
              <span className="tile-label">HRVT2 · α1 = {nf(2).format(HRVT2_ALPHA)}</span>
              <span className="tile-value">
                {th.hrvt2 ? `${th.flags.includes('hrvt2_extrapolated') ? '≈ ' : ''}${Math.round(th.hrvt2.hr)} bpm` : '—'}
              </span>
              {th.hrvt2 && <small>{t('analyse.at')} {formatTime(th.hrvt2.t)}</small>}
              {th.hrvt2 && rampAt(th.hrvt2.t) && <small>{t('analyse.ramp')} ≈ {rampAt(th.hrvt2.t)}</small>}
            </div>
          </section>
          {loaded.test && (th.hrvt1 || th.hrvt2) && <p className="hint">{t('analyse.rampNote')}</p>}
          {hasSpeed && (
            <>
              <label className="field">
                {t('analyse.speedUnit')}
                <select value={speedUnit} onChange={(e) => changeUnit(e.target.value as SpeedUnit)}>
                  <option value="kmh">{UNIT_LABEL.kmh}</option>
                  <option value="mph">{UNIT_LABEL.mph}</option>
                </select>
              </label>
              {testUnit !== speedUnit && (
                <p className="hint">
                  {t('analyse.converted')} {UNIT_LABEL[testUnit]}.
                </p>
              )}
            </>
          )}

          {th.fitHr && (
            <p className="fit-info">
              {t('analyse.fitQuality')} r² = {nf(2).format(th.fitHr.r2)} · {th.fitHr.n} {t('analyse.windows')}
            </p>
          )}

          {th.flags.length > 0 && (
            <ul className="flags">
              {th.flags.map((f) => (
                <li key={f}>
                  <span aria-hidden>{f === 'manual_bounds' ? '✋' : '⚠️'}</span> {t(FLAG_MESSAGES[f])}
                </li>
              ))}
            </ul>
          )}
          {loaded.analysis.artifactPct > WARN_ARTIFACT_PCT && <p className="note">⚠️ {t('analyse.artifactWarn')}</p>}

          {hrPoints.length > 0 && (
            <>
              <Alpha1Chart
                title={t('chart.vsHr')}
                xLabel={t('chart.hr')}
                points={hrPoints}
                formatX={(x) => String(Math.round(x))}
                refLabels={{ hrvt1: '0,75 · HRVT1', hrvt2: '0,50 · HRVT2' }}
                fit={th.fitHr && segHr.length ? { a: th.fitHr.intercept, b: th.fitHr.slope, x0: Math.min(...segHr), x1: Math.max(...segHr) } : null}
                markers={[th.hrvt1 && { x: th.hrvt1.hr, label: `${Math.round(th.hrvt1.hr)}` }, th.hrvt2 && { x: th.hrvt2.hr, label: `${Math.round(th.hrvt2.hr)}` }].filter((m): m is { x: number; label: string } => !!m)}
              />
              <p className="legend">
                <span className="legend-item"><span className="key key-in" /> {t('chart.inFit')}</span>
                <span className="legend-item"><span className="key key-out" /> {t('chart.outFit')}</span>
                <span className="legend-item"><span className="key key-fit" /> {t('chart.fitLine')}</span>
              </p>

              <Alpha1Chart
                title={t('chart.vsTime')}
                xLabel={t('chart.time')}
                points={timePoints}
                formatX={formatTime}
                refLabels={{ hrvt1: '0,75', hrvt2: '0,50' }}
                shade={th.segment ? { x0: th.segment.startT, x1: th.segment.endT } : null}
              />

              {th.segment && (
                <fieldset className="segment">
                  <legend>{t('analyse.segment')}</legend>
                  <p className="hint">{t('analyse.segmentHint')}</p>
                  <label>
                    {t('analyse.start')} {formatTime(th.segment.startT)}
                    <input
                      type="range"
                      min={tMin}
                      max={tMax}
                      step={5}
                      value={th.segment.startT}
                      onChange={(e) => setBounds({ startT: Math.min(Number(e.target.value), th.segment!.endT - 30), endT: th.segment!.endT })}
                    />
                  </label>
                  <label>
                    {t('analyse.end')} {formatTime(th.segment.endT)}
                    <input
                      type="range"
                      min={tMin}
                      max={tMax}
                      step={5}
                      value={th.segment.endT}
                      onChange={(e) => setBounds({ startT: th.segment!.startT, endT: Math.max(Number(e.target.value), th.segment!.startT + 30) })}
                    />
                  </label>
                  {bounds && <button onClick={() => setBounds(null)}>{t('analyse.auto')}</button>}
                </fieldset>
              )}

              <details>
                <summary>{t('analyse.table')}</summary>
                <table>
                  <thead>
                    <tr>
                      <th>{t('chart.time')}</th>
                      <th>{t('chart.hr')}</th>
                      <th>α1</th>
                      <th>RMSSD (ms)</th>
                      <th>{t('analyse.artifacts')} %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {windows.filter((_, i) => i % 6 === 0).map((w) => (
                      <tr key={w.t}>
                        <td>{formatTime(w.t)}</td>
                        <td>{Math.round(w.hr)}</td>
                        <td>{Number.isFinite(w.alpha1) ? nf(2).format(w.alpha1) : '—'}</td>
                        <td>{Number.isFinite(w.rmssd) ? nf(1).format(w.rmssd) : '—'}</td>
                        <td>{nf(1).format(w.artifactPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          )}
          </>
          )}
        </>
      )}
    </div>
  )
}
