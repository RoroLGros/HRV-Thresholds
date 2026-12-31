// Guided incremental test: profile → health screening → "are you fresh?" →
// suggested protocol (editable) → run with on-screen, voice and vibration cues.

import { useContext, useEffect, useRef, useState } from 'react'
import {
  expectedRampSec,
  formatDuration,
  fromUnit,
  paceOf,
  parseDuration,
  sanitize,
  stageAt,
  suggestProtocol,
  toUnit,
  withSpeedUnit,
  type Level,
  type Modality,
  type Profile,
  type Protocol,
  type RunAbility,
  type SpeedUnit,
  type Target,
} from '../protocol/protocol'
import { assess, emptyHealth, emptyReadiness, type HealthAnswers, type Readiness } from '../protocol/screening'
import { buzz, say, setVoice, unlockVoice } from '../record/cues'
import { useRecording } from '../record/useRecording'
import { missedBeatTimes } from '../record/timing'
import { analyseBeats, dataProgress, progressIssue, type DataProgress, type ProgressIssue } from '../core'
import { isWakeLockSupported } from '../record/wakeLock'
import { listSessions, type Session, type TestInfo } from '../record/storage'
import { kindOf, latestCalibration, type Calibration } from '../record/calibration'
import { currentUserId, ownerOf, profileKey } from '../record/users'
import { LangContext, useT, type Lang, type MessageKey } from '../i18n'
import { BreathingSwitch, DoneView, LiveBox, LiveSwitch, Stats } from './recordParts'
import { formatTime, LIVE_PREF, SPEED_UNIT_KEY, UNIT_LABEL, useUnits } from './format'
import { SpeedUnitSelect } from './SpeedUnitSelect'

const VOICE_KEY = 'hrv-seuils.voice'
const QAAP_URL: Record<Lang, string> = {
  fr: 'https://eparmedx.com/wp-content/uploads/2024/01/QAAP-Plus-Jan-2024-1.pdf',
  en: 'https://eparmedx.com/',
}

interface ProfileForm {
  modality: Modality
  birthYear: string
  weight: string
  /** Runners: do they know a recent 5k or 10k time? */
  knowsTime: boolean
  ability: RunAbility | ''
  t5k: string
  t10k: string
  ftp: string
  level: Level | ''
}

const emptyForm: ProfileForm = { modality: 'treadmill', birthYear: '', weight: '', knowsTime: true, ability: '', t5k: '', t10k: '', ftp: '', level: '' }

function loadForm(): ProfileForm {
  try {
    return { ...emptyForm, ...JSON.parse(localStorage.getItem(profileKey(currentUserId())) ?? '{}') }
  } catch {
    return emptyForm
  }
}

const num = (s: string) => {
  const v = Number(s.replace(',', '.'))
  return s.trim() && Number.isFinite(v) && v > 0 ? v : undefined
}

function toProfile(f: ProfileForm): Profile {
  return {
    modality: f.modality,
    birthYear: num(f.birthYear),
    weightKg: num(f.weight),
    time5k: f.knowsTime ? parseDuration(f.t5k) : undefined,
    time10k: f.knowsTime ? parseDuration(f.t10k) : undefined,
    runAbility: f.knowsTime ? undefined : f.ability || undefined,
    ftp: num(f.ftp),
    level: f.level || undefined,
  }
}

const MODALITIES: Modality[] = ['treadmill', 'outdoor', 'bike', 'walk']
const ABILITIES: RunAbility[] = ['none', 'breaks', 'steady', 'regular', 'training']
const LEVELS: Level[] = ['untrained', 'recreational', 'trained']

type Step = 'profile' | 'health' | 'ready' | 'protocol' | 'run'

export function GuidedTest({ onAnalyse, onBack }: { onAnalyse: (s: Session) => void; onBack: () => void }) {
  const t = useT()
  const [step, setStep] = useState<Step>('profile')
  const [form, setForm] = useState<ProfileForm>(loadForm)
  const [health, setHealth] = useState<HealthAnswers>(emptyHealth)
  const [ready, setReady] = useState<Readiness>(emptyReadiness)
  const [protocol, setProtocol] = useState<Protocol | null>(null)
  const [mode, setMode] = useState<TestInfo['mode']>('submax')
  const [showLive, setShowLive] = useState(() => localStorage.getItem(LIVE_PREF) === '1')
  const [voice, setVoiceState] = useState(() => localStorage.getItem(VOICE_KEY) !== '0')
  const lang = useContext(LangContext)
  const r = useRecording(showLive)

  // What this person's last test says, to adapt this one.
  const [calibration, setCalibration] = useState<Calibration | null>(null)
  const [useLast, setUseLast] = useState(true)
  const kind = kindOf(form.modality)
  const choosing = step === 'profile'
  useEffect(() => {
    if (!choosing) return
    let stale = false
    void listSessions().then(
      (all) => !stale && setCalibration(kind && latestCalibration(all.filter((s) => s.finished && ownerOf(s) === currentUserId()), kind)),
      () => !stale && setCalibration(null),
    )
    return () => {
      stale = true
    }
  }, [kind, choosing])

  const profile: Profile = { ...toProfile(form), testAnchor: kind && useLast ? calibration?.anchor : undefined }
  const [year] = useState(() => new Date().getFullYear())
  const age = profile.birthYear ? year - profile.birthYear : undefined
  const { blockers, cautions } = assess(health, ready, age)

  function toProtocol() {
    localStorage.setItem(profileKey(currentUserId()), JSON.stringify(form))
    const suggested = suggestProtocol(profile)
    const onTreadmill = profile.modality === 'treadmill' || profile.modality === 'walk'
    const mph = onTreadmill && localStorage.getItem(SPEED_UNIT_KEY) === 'mph'
    setProtocol(suggested && mph ? withSpeedUnit(suggested, 'mph') : suggested)
    setStep('protocol')
  }

  // Started from the tap on "Start": iPhone only allows speech that begins with a tap.
  function startTest() {
    if (!protocol) return
    setVoice(voice)
    unlockVoice(lang === 'fr' ? 'fr-CA' : 'en-CA')
    r.start(t('guided.sessionName'), { protocol: sanitize(protocol), mode, cautions })
    setStep('run')
  }

  if (step === 'run' && r.session?.test && r.phase !== 'idle') {
    return (
      <GuidedRun
        r={r}
        info={r.session.test}
        showLive={showLive}
        setShowLive={setShowLive}
        voice={voice}
        setVoiceState={setVoiceState}
        onAnalyse={onAnalyse}
        onNew={() => {
          r.setPhase('idle')
          // Back to the start: the test just done can adapt the next one.
          setStep('profile')
        }}
      />
    )
  }

  return (
    <div className="record guided">
      <button className="link back" onClick={() => (step === 'profile' ? onBack() : setStep(step === 'protocol' ? 'ready' : step === 'ready' ? 'health' : 'profile'))}>
        ← {t('test.back')}
      </button>
      <ol className="steps" aria-label={t('test.guided')}>
        {(['profile', 'health', 'ready', 'protocol'] as const).map((s, i) => (
          <li key={s} aria-current={s === step ? 'step' : undefined}>
            {i + 1}. {t(`guided.step.${s}` as MessageKey)}
          </li>
        ))}
      </ol>

      {step === 'profile' && <ProfileStep form={form} setForm={setForm} calibration={kind && calibration} useLast={useLast} setUseLast={setUseLast} onNext={() => setStep('health')} />}
      {step === 'health' && <HealthStep health={health} setHealth={setHealth} onNext={() => setStep('ready')} />}
      {step === 'ready' && <ReadyStep ready={ready} setReady={setReady} onNext={toProtocol} />}
      {step === 'protocol' && (
        <ProtocolStep
          profile={profile}
          protocol={protocol}
          setProtocol={setProtocol}
          mode={mode}
          setMode={setMode}
          blockers={blockers}
          cautions={cautions}
          connected={r.connected}
          onStart={startTest}
          onEditProfile={() => setStep('profile')}
        />
      )}
    </div>
  )
}

// ── Step 1: profile ─────────────────────────────────────────────

function ProfileStep(props: {
  form: ProfileForm
  setForm: (f: ProfileForm) => void
  calibration: Calibration | null
  useLast: boolean
  setUseLast: (on: boolean) => void
  onNext: () => void
}) {
  const { form, setForm, calibration, useLast, setUseLast, onNext } = props
  const t = useT()
  const u = useUnits()
  const lang = useContext(LangContext)
  const calibrated = !!calibration && useLast
  const set = (k: keyof ProfileForm) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })
  const runner = (form.modality === 'treadmill' || form.modality === 'outdoor') && !calibrated
  const p = toProfile(form)
  const badTime = (s: string) => s.trim() !== '' && parseDuration(s) === undefined
  const missing =
    (runner && !p.time5k && !p.time10k && !p.runAbility) || (form.modality === 'bike' && !calibrated && !p.ftp && (!p.weightKg || !p.level))

  return (
    <section className="form">
      <p className="hint">{t('guided.profileIntro')}</p>
      <fieldset>
        <legend>{t('guided.modality')}</legend>
        {MODALITIES.map((m) => (
          <label key={m} className="choice">
            <input type="radio" name="modality" checked={form.modality === m} onChange={() => setForm({ ...form, modality: m })} />
            {t(`modality.${m}` as MessageKey)}
          </label>
        ))}
      </fieldset>

      <label className="field">
        {t('guided.birthYear')}
        <input inputMode="numeric" placeholder="1998" value={form.birthYear} onChange={set('birthYear')} />
      </label>

      {calibration && (
        <div className="note">
          <label className="switch">
            <input type="checkbox" checked={useLast} onChange={(e) => setUseLast(e.target.checked)} />
            <span>
              {t('guided.useLast')} ({new Intl.DateTimeFormat(lang === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium' }).format(calibration.at)})
            </span>
          </label>
          <p className="hint">
            {t(`calibration.${calibration.basis}`)}{' '}
            {form.modality === 'bike'
              ? `${u.n0.format(calibration.anchor)} W`
              : u.speed(calibration.anchor, localStorage.getItem(SPEED_UNIT_KEY) === 'mph' && form.modality === 'treadmill' ? 'mph' : 'kmh')}
          </p>
        </div>
      )}

      {runner && (
        <fieldset>
          <legend>{t('guided.knowsTime')}</legend>
          <label className="choice">
            <input type="radio" name="knowsTime" checked={form.knowsTime} onChange={() => setForm({ ...form, knowsTime: true })} />
            {t('guided.knowsTimeYes')}
          </label>
          <label className="choice">
            <input type="radio" name="knowsTime" checked={!form.knowsTime} onChange={() => setForm({ ...form, knowsTime: false })} />
            {t('guided.knowsTimeNo')}
          </label>
        </fieldset>
      )}

      {runner && !form.knowsTime && (
        <>
          <fieldset>
            <legend>{t('guided.ability')}</legend>
            <small className="hint">{t('guided.abilityHint')}</small>
            {ABILITIES.map((a) => (
              <label key={a} className="choice">
                <input type="radio" name="ability" checked={form.ability === a} onChange={() => setForm({ ...form, ability: a })} />
                {t(`ability.${a}`)}
              </label>
            ))}
          </fieldset>
          {form.ability === 'none' && (
            <>
              <p className="note">ℹ️ {t('guided.walkInstead')}</p>
              <button onClick={() => setForm({ ...form, modality: 'walk' })}>{t('guided.switchToWalk')}</button>
            </>
          )}
          <small className="hint">{t('guided.abilityNote')}</small>
        </>
      )}

      {runner && form.knowsTime && (
        <>
          <label className="field">
            {t('guided.time5k')}
            <input inputMode="numeric" placeholder="25:00" value={form.t5k} onChange={set('t5k')} aria-invalid={badTime(form.t5k)} />
          </label>
          <label className="field">
            {t('guided.time10k')}
            <input inputMode="numeric" placeholder="52:30" value={form.t10k} onChange={set('t10k')} aria-invalid={badTime(form.t10k)} />
          </label>
          <small className="hint">{t('guided.timeHint')}</small>
        </>
      )}

      {form.modality === 'bike' && !calibrated && (
        <>
          <label className="field">
            {t('guided.ftp')}
            <input inputMode="numeric" placeholder="220" value={form.ftp} onChange={set('ftp')} />
          </label>
          {!p.ftp && (
            <>
              <small className="hint">{t('guided.noFtp')}</small>
              <label className="field">
                {t('guided.weight')}
                <input inputMode="decimal" placeholder="70" value={form.weight} onChange={set('weight')} />
              </label>
              <label className="field">
                {t('guided.level')}
                <select value={form.level} onChange={set('level')}>
                  <option value="">—</option>
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>{t(`level.${l}` as MessageKey)}</option>
                  ))}
                </select>
              </label>
            </>
          )}
        </>
      )}

      {form.modality === 'walk' && <small className="hint">{t('guided.walkHint')}</small>}
      {missing && runner && <p className="note">{t(form.knowsTime ? 'guided.needTime' : 'guided.needAbility')}</p>}

      <button className="primary big" disabled={missing} onClick={onNext}>{t('guided.next')}</button>
      <small className="hint">{t('guided.profilePrivate')}</small>
    </section>
  )
}

// ── Step 2: health ──────────────────────────────────────────────

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: MessageKey }) {
  const t = useT()
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{t(label)}</span>
    </label>
  )
}

function HealthStep({ health, setHealth, onNext }: { health: HealthAnswers; setHealth: (h: HealthAnswers) => void; onNext: () => void }) {
  const t = useT()
  const lang = useContext(LangContext)
  const set = (k: keyof HealthAnswers) => (v: boolean) => setHealth({ ...health, [k]: v })
  return (
    <section className="form">
      <p>
        {t('health.qaapIntro')}{' '}
        <a href={QAAP_URL[lang]} target="_blank" rel="noreferrer">{t('health.qaapLink')}</a>
      </p>
      <Check checked={health.attested} onChange={set('attested')} label="health.attest" />
      <p className="hint">{t('health.applies')}</p>
      <Check checked={health.rhythm} onChange={set('rhythm')} label="health.rhythm" />
      <Check checked={health.drugs} onChange={set('drugs')} label="health.drugs" />
      <Check checked={health.condition} onChange={set('condition')} label="health.condition" />
      <Check checked={health.pregnant} onChange={set('pregnant')} label="health.pregnant" />
      <p className="note">ℹ️ {t('health.strapLimits')}</p>
      <button className="primary big" disabled={!health.attested} onClick={onNext}>{t('guided.next')}</button>
      {!health.attested && <small className="hint">{t('health.attestNeeded')}</small>}
    </section>
  )
}

// ── Step 3: are you fresh? ──────────────────────────────────────

function ReadyStep({ ready, setReady, onNext }: { ready: Readiness; setReady: (r: Readiness) => void; onNext: () => void }) {
  const t = useT()
  const set = (k: keyof Readiness) => (v: boolean) => setReady({ ...ready, [k]: v })
  return (
    <section className="form">
      <p className="hint">{t('ready.intro')}</p>
      <Check checked={ready.sick} onChange={set('sick')} label="ready.sick" />
      <Check checked={ready.hardSession48h} onChange={set('hardSession48h')} label="ready.hard48h" />
      <Check checked={ready.exercisedToday} onChange={set('exercisedToday')} label="ready.today" />
      {ready.sick && <p className="note">⛔ {t('ready.sickBlock')}</p>}
      {(ready.hardSession48h || ready.exercisedToday) && <p className="note">⚠️ {t('caution.fatigue')}</p>}
      <ul className="tips">
        <li>{t('ready.tipFan')}</li>
        <li>{t('ready.tipBreath')}</li>
        <li>{t('ready.tipStrap')}</li>
      </ul>
      <button className="primary big" disabled={ready.sick} onClick={onNext}>{t('guided.next')}</button>
    </section>
  )
}

// ── Step 4: protocol ────────────────────────────────────────────

function NumberField({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      {label}
      <input type="number" inputMode="decimal" step={step} min={0} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

function ProtocolStep(props: {
  profile: Profile
  protocol: Protocol | null
  setProtocol: (p: Protocol) => void
  mode: TestInfo['mode']
  setMode: (m: TestInfo['mode']) => void
  blockers: string[]
  cautions: string[]
  connected: boolean
  onStart: () => void
  onEditProfile: () => void
}) {
  const t = useT()
  const u = useUnits()
  const { protocol: p, setProtocol, connected } = props
  // Last unit change: switching straight back restores the exact values (no rounding drift).
  const lastSwitch = useRef<{ from: Protocol; to: Protocol } | null>(null)

  if (!p) {
    return (
      <section className="form">
        <p className="note">{t('guided.needTime')}</p>
        <button onClick={props.onEditProfile}>{t('guided.step.profile')}</button>
      </section>
    )
  }
  const speedUnit = p.speedUnit ?? 'kmh'
  const unit = p.modality === 'bike' ? 'W' : UNIT_LABEL[speedUnit]
  const upd = (k: keyof Protocol) => (v: number) => setProtocol({ ...p, [k]: v })
  // Speeds are stored in km/h but typed in the treadmill's unit (power is left as is).
  const shown = (v: number) => (p.modality === 'bike' ? v : Math.round(toUnit(v, speedUnit) * 1000) / 1000)
  const updTarget = (k: 'warmupTarget' | 'start' | 'increment') => (v: number) =>
    upd(k)(p.modality === 'bike' ? v : fromUnit(v, speedUnit))
  function changeUnit(next: SpeedUnit) {
    if (!p || next === speedUnit) return
    localStorage.setItem(SPEED_UNIT_KEY, next)
    const last = lastSwitch.current
    const to = last?.to === p ? last.from : withSpeedUnit(p, next)
    lastSwitch.current = { from: p, to }
    setProtocol(to)
  }
  const ramp = expectedRampSec(sanitize(p))
  const runner = p.modality === 'treadmill' || p.modality === 'outdoor'

  return (
    <section className="form">
      <h2>{t(`modality.${p.modality}` as MessageKey)}</h2>
      <p className="hint">{t(props.profile.testAnchor ? 'protocol.fromTest' : 'protocol.suggestion')}</p>

      {(p.modality === 'treadmill' || p.modality === 'walk') && (
        <SpeedUnitSelect label={t('protocol.speedUnit')} value={speedUnit} onChange={changeUnit} />
      )}

      <div className="grid2">
        <NumberField label={`${t('protocol.warmupMin')}`} value={p.warmupSec / 60} step={1} onChange={(v) => setProtocol({ ...p, warmupSec: v * 60 })} />
        <NumberField label={`${t('protocol.warmupTarget')} (${unit})`} value={shown(p.warmupTarget)} step={p.modality === 'bike' ? 5 : 0.1} onChange={updTarget('warmupTarget')} />
        <NumberField label={`${t(p.modality === 'walk' ? 'protocol.walkSpeed' : 'protocol.start')} (${unit})`} value={shown(p.start)} step={p.modality === 'bike' ? 5 : 0.1} onChange={updTarget('start')} />
        <NumberField label={`${t(p.modality === 'walk' ? 'protocol.walkIncrement' : 'protocol.increment')} (${unit})`} value={shown(p.increment)} step={p.modality === 'bike' ? 1 : 0.1} onChange={updTarget('increment')} />
        <label className="field">
          {t('protocol.stepDuration')}
          <select value={p.stepSec} onChange={(e) => upd('stepSec')(Number(e.target.value))}>
            {[60, 90, 120].map((s) => (
              <option key={s} value={s}>{formatDuration(s)}</option>
            ))}
          </select>
        </label>
      </div>

      {p.modality === 'walk' && <p className="hint">{t('protocol.walkExplain')}</p>}
      {p.modality === 'treadmill' && <p className="hint">{t('protocol.grade1')}</p>}
      {runner && (
        <p className="hint">
          {t('protocol.startPace')} {formatDuration(paceOf(p.start))} /km
        </p>
      )}
      {ramp !== undefined && (
        <p className="hint">
          {t('protocol.expected')} ≈ {Math.round(ramp / 60)} min ({u.value(p, p.anchor!)}). {t('protocol.anchorNote')}
        </p>
      )}

      <fieldset>
        <legend>{t('protocol.mode')}</legend>
        <label className="choice">
          <input type="radio" name="mode" checked={props.mode === 'submax'} onChange={() => props.setMode('submax')} />
          <span>
            <strong>{t('protocol.submax')}</strong> — {t('protocol.submaxHint')}
          </span>
        </label>
        <label className="choice">
          <input type="radio" name="mode" checked={props.mode === 'full'} onChange={() => props.setMode('full')} />
          <span>
            <strong>{t('protocol.full')}</strong> — {t('protocol.fullHint')}
          </span>
        </label>
      </fieldset>

      <p className="note">⚠️ {t(`safety.${p.modality}` as MessageKey)}</p>
      {p.modality === 'outdoor' && <p className="note">ℹ️ {t('protocol.outdoorNote')}</p>}
      {props.cautions.includes('rhythm') && <p className="note">⛔ {t('caution.rhythm')}</p>}
      {props.cautions.includes('notValidated') && <p className="note">⚠️ {t('caution.notValidated')}</p>}
      {props.cautions.includes('fatigue') && <p className="note">⚠️ {t('caution.fatigue')}</p>}

      <details className="symptoms" open>
        <summary>{t('safety.stopTitle')}</summary>
        <p>{t('safety.stopList')}</p>
      </details>

      <BreathingSwitch />
      {!connected && <p className="note">⚠️ {t('record.connectFirst')}</p>}
      <button className="primary big" disabled={!connected || props.blockers.length > 0} onClick={props.onStart}>
        {t('guided.start')}
      </button>
      <p className="hint">{t('record.screenOn')}</p>
    </section>
  )
}

// ── Run ─────────────────────────────────────────────────────────

function GuidedRun(props: {
  r: ReturnType<typeof useRecording>
  info: TestInfo
  showLive: boolean
  setShowLive: (on: boolean) => void
  voice: boolean
  setVoiceState: (on: boolean) => void
  onAnalyse: (s: Session) => void
  onNew: () => void
}) {
  const { r, info, showLive, setShowLive, voice, setVoiceState, onAnalyse, onNew } = props
  const t = useT()
  const lang = useContext(LangContext)
  const speechLang = lang === 'fr' ? 'fr-CA' : 'en-CA'
  const u = useUnits()
  const p = info.protocol
  const [symptom, setSymptom] = useState(false)
  const lastStage = useRef('')
  const warned = useRef('')
  const [progress, setProgress] = useState<DataProgress>({ hrvt1: false, hrvt2: false })
  const [issue, setIssue] = useState<ProgressIssue | null>(null)
  const lastCheck = useRef(0)

  const stage = r.phase === 'recording' && !r.settling ? stageAt(p, r.elapsed) : null

  // Cues at each stage change, and a short vibration 10 s before.
  useEffect(() => {
    if (!stage) return
    const key = `${stage.phase}-${stage.step}`
    if (key !== lastStage.current) {
      lastStage.current = key
      const name = stage.phase === 'warmup' ? t('run.warmup') : `${t('run.step')} ${stage.step}`
      say(`${name}. ${spoken(stage.target, p.speedUnit, u, t)}`, speechLang)
      buzz([200, 100, 200])
    } else if (stage.remaining <= 10 && warned.current !== key) {
      warned.current = key
      buzz(150)
    }
  })

  // Every 30 s: analyse the data so far and tell when each threshold is covered.
  // Information only: the person decides when to stop.
  useEffect(() => {
    if (r.phase !== 'recording' || r.settling || !r.timed || r.now - lastCheck.current < 30000) return
    lastCheck.current = r.now
    const a = analyseBeats(r.timed.beats, {}, missedBeatTimes(r.timed.gaps))
    const next = dataProgress(a.windows, a.thresholds, p.warmupSec)
    setIssue(progressIssue(a.windows, a.thresholds))
    // Once covered, stays covered (a later noisy window should not take the message back).
    setProgress((prev) =>
      (next.hrvt1 && !prev.hrvt1) || (next.hrvt2 && !prev.hrvt2)
        ? { hrvt1: prev.hrvt1 || next.hrvt1, hrvt2: prev.hrvt2 || next.hrvt2 }
        : prev,
    )
  }, [r.now, r.phase, r.settling, r.timed, p.warmupSec])

  // Announce each new message once (voice + vibration).
  const enough = progress.hrvt2 ? 'run.enough2' : progress.hrvt1 ? (info.mode === 'submax' ? 'run.enough1Submax' : 'run.enough1Full') : null
  const announced = useRef<string | null>(null)
  useEffect(() => {
    if (!enough || announced.current === enough) return
    announced.current = enough
    say(t(enough), speechLang)
    buzz([300, 100, 300])
  }, [enough, t, speechLang])

  function confirmStop(): boolean {
    const why = issue ? `\n\n${t(`run.issue.${issue}`)}` : ''
    if (!progress.hrvt1) return window.confirm(t('run.confirmEarly1') + why)
    if (info.mode === 'full' && !progress.hrvt2) return window.confirm(t('run.confirmEarly2') + why)
    return window.confirm(t('record.confirmStop'))
  }

  function toggleVoice(on: boolean) {
    setVoiceState(on)
    setVoice(on)
    localStorage.setItem(VOICE_KEY, on ? '1' : '0')
  }

  function toggleLive(on: boolean) {
    if (on) r.resetLive()
    setShowLive(on)
    localStorage.setItem(LIVE_PREF, on ? '1' : '0')
  }

  if (r.phase === 'done') {
    return (
      <DoneView r={r} onAnalyse={onAnalyse} onNew={onNew}>
        {symptom ? <p className="note">⛔ {t('safety.afterSymptom')}</p> : <p className="note">{t('run.cooldown')}</p>}
      </DoneView>
    )
  }
  return (
    <div className="record run">
      {r.settling || !stage ? (
        <p className="big-number">
          {t('record.settling')} {r.settleLeft} s
        </p>
      ) : (
        <>
          <p className="stage-name">
            {stage.phase === 'warmup' ? t('run.warmup') : `${t('run.step')} ${stage.step}`} · {t('run.left')} {formatTime(stage.remaining)}
          </p>
          <p className="target" aria-live="polite">{u.target(stage.target, p.speedUnit)}</p>
          {(p.modality === 'treadmill' || p.modality === 'outdoor') && stage.target.speed && (
            <p className="pace">{formatDuration(paceOf(stage.target.speed))} /km</p>
          )}
          <p className="hint">
            {t('run.next')} {u.target(stage.next, p.speedUnit)} · {t('run.total')} {formatTime(r.elapsed)}
          </p>
        </>
      )}

      {enough ? (
        <div className="enough" role="status">
          <p>✅ {t(enough!)}</p>
          <small>{t('run.enoughNote')}</small>
        </div>
      ) : null}
      {issue && !progress.hrvt2 && <p className="note">⚠️ {t(`run.issue.${issue}`)}</p>}
      <Stats r={r} />
      <p className="hint">{t(info.mode === 'submax' ? 'run.rpeSubmax' : 'run.rpeFull')}</p>

      <label className="switch">
        <input type="checkbox" checked={voice} onChange={(e) => toggleVoice(e.target.checked)} />
        {t('run.voice')}
      </label>
      <LiveSwitch on={showLive} onChange={toggleLive} />
      {showLive && <LiveBox r={r} />}
      {!r.connected && <p className="note">⚠️ {t('record.stripLost')}</p>}
      {!isWakeLockSupported() && <p className="note">⚠️ {t('record.noWakeLock')}</p>}

      <button className="danger big" onClick={() => confirmStop() && r.stop()}>
        {t('record.stop')}
      </button>
      <details className="symptoms">
        <summary>{t('safety.stopTitle')}</summary>
        <p>{t('safety.stopList')}</p>
      </details>
      <button
        className="danger"
        onClick={() => {
          setSymptom(true)
          say(t('safety.afterSymptomShort'), speechLang)
          r.stop()
        }}
      >
        {t('run.symptom')}
      </button>
    </div>
  )
}

function spoken(x: Target, unit: SpeedUnit = 'kmh', u: ReturnType<typeof useUnits>, t: (k: MessageKey) => string): string {
  const parts: string[] = []
  if (x.power !== undefined) parts.push(`${u.n0.format(x.power)} ${t('voice.watts')}`)
  if (x.speed !== undefined) parts.push(`${u.n1.format(toUnit(x.speed, unit))} ${t(`voice.${unit}`)}`)
  if (x.grade !== undefined && x.grade > 0) parts.push(`${t('voice.grade')} ${u.n0.format(x.grade)} ${t('voice.percent')}`)
  return parts.join(', ')
}
