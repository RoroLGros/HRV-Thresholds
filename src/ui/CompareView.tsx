// Side-by-side thresholds of several recordings, oldest first.

import { useContext, useMemo, useState } from 'react'
import { HRVT1_ALPHA, HRVT2_ALPHA, WARN_ARTIFACT_PCT } from '../core'
import { toUnit, type SpeedUnit } from '../protocol/protocol'
import { comparability, summarise, type TestSummary, type ThresholdSummary } from '../record/compare'
import type { Session } from '../record/storage'
import { LangContext, useT, type MessageKey } from '../i18n'
import { FLAG_MESSAGES, loadAnalyseUnit, saveAnalyseUnit, useUnits } from './format'
import { SpeedUnitSelect } from './SpeedUnitSelect'

const round1 = (x: number) => Math.round(x * 10) / 10

export function CompareView({ sessions, onBack }: { sessions: Session[]; onBack: () => void }) {
  const t = useT()
  const u = useUnits()
  const lang = useContext(LangContext)
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA'
  const [unit, setUnit] = useState<SpeedUnit>(loadAnalyseUnit)
  const tests = useMemo(() => [...sessions].sort((a, b) => a.startedAt - b.startedAt).map(summarise), [sessions])

  const match = comparability(sessions)
  const modality = sessions[0]?.test?.protocol.modality
  const hasSpeed = sessions.some((s) => s.test && s.test.protocol.modality !== 'bike')
  // The change column only makes sense for two tests.
  const pair = tests.length === 2 ? tests : null
  const date = new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeStyle: 'short' })
  const signed = (digits: number) => new Intl.NumberFormat(loc, { signDisplay: 'exceptZero', minimumFractionDigits: digits, maximumFractionDigits: digits })

  // Differences use the rounded values, so that they match what is shown.
  function hrChange(a: ThresholdSummary | null, b: ThresholdSummary | null): string {
    return a && b ? `${signed(0).format(Math.round(b.hr) - Math.round(a.hr))} bpm` : '—'
  }
  function targetChange(a: ThresholdSummary | null, b: ThresholdSummary | null): string {
    // Walking test: speed AND grade change, so there is no single difference to show.
    if (match === 'differentType' || modality === 'walk' || !a?.target || !b?.target) return '—'
    if (a.target.power !== undefined && b.target.power !== undefined)
      return `${signed(0).format(Math.round(b.target.power) - Math.round(a.target.power))} W`
    if (a.target.speed !== undefined && b.target.speed !== undefined)
      return `${signed(1).format(round1(toUnit(b.target.speed, unit)) - round1(toUnit(a.target.speed, unit)))} ${unit === 'mph' ? 'mph' : 'km/h'}`
    return '—'
  }

  const warnings = (x: TestSummary): string[] => [
    ...(x.blocked ? [t('caution.rhythm')] : []),
    ...(x.session.test?.cautions ?? []).filter((c) => c !== 'rhythm').map((c) => t(`caution.${c}` as MessageKey)),
    ...x.flags.map((f) => t(FLAG_MESSAGES[f])),
    ...(x.artifactPct > WARN_ARTIFACT_PCT ? [t('analyse.artifactWarn')] : []),
  ]
  const warned = tests.map((x) => ({ x, list: warnings(x) })).filter((w) => w.list.length > 0)

  const rows = (['hrvt1', 'hrvt2'] as const).map((key) => ({
    key,
    title: `${key.toUpperCase()} · α1 = ${new Intl.NumberFormat(loc, { minimumFractionDigits: 2 }).format(key === 'hrvt1' ? HRVT1_ALPHA : HRVT2_ALPHA)}`,
  }))

  return (
    <div className="compare">
      <button className="link back" onClick={onBack}>← {t('test.back')}</button>
      <h2>{t('compare.title')}</h2>
      {hasSpeed && (
        <SpeedUnitSelect
          label={t('analyse.speedUnit')}
          value={unit}
          onChange={(next) => {
            saveAnalyseUnit(next)
            setUnit(next)
          }}
        />
      )}

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <td />
              {tests.map((x) => (
                <th key={x.session.id} scope="col">
                  {date.format(x.session.startedAt)}
                  <small>{x.session.test ? t(`modality.${x.session.test.protocol.modality}` as MessageKey) : t('test.free')}</small>
                </th>
              ))}
              {pair && <th scope="col">{t('compare.change')}</th>}
            </tr>
          </thead>
          {rows.map(({ key, title }) => (
            <tbody key={key}>
              <tr>
                <th className="group" colSpan={tests.length + (pair ? 2 : 1)} scope="rowgroup">{title}</th>
              </tr>
              <tr>
                <th scope="row">{t('compare.hr')}</th>
                {tests.map((x) => {
                  const th = x[key]
                  return (
                    <td key={x.session.id}>
                      <strong>{th ? `${th.extrapolated ? '≈ ' : ''}${Math.round(th.hr)} bpm` : '—'}</strong>
                    </td>
                  )
                })}
                {pair && <td>{hrChange(pair[0][key], pair[1][key])}</td>}
              </tr>
              <tr>
                <th scope="row">{t('compare.target')}</th>
                {tests.map((x) => {
                  const target = x[key]?.target
                  return <td key={x.session.id}>{target ? `≈ ${u.target(target, unit)}` : '—'}</td>
                })}
                {pair && <td>{targetChange(pair[0][key], pair[1][key])}</td>}
              </tr>
            </tbody>
          ))}
        </table>
      </div>

      {match === 'differentType' && <p className="note">⚠️ {t('compare.differentType')}</p>}
      {match === 'differentRamp' && <p className="note">⚠️ {t('compare.differentRamp')}</p>}
      {warned.map(({ x, list }) => (
        <div key={x.session.id} className="note">
          <strong>{date.format(x.session.startedAt)}</strong>
          <ul className="flags">
            {list.map((text) => (
              <li key={text}>⚠️ {text}</li>
            ))}
          </ul>
        </div>
      ))}
      <p className="hint">{t('compare.note')}</p>
      {hasSpeed && <p className="hint">{t('analyse.rampNote')}</p>}
    </div>
  )
}
