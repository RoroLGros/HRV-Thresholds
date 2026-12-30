import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { syntheticRamp } from '../../src/core/demo'
import { LangContext } from '../../src/i18n'
import { suggestProtocol, withSpeedUnit, type Protocol } from '../../src/protocol/protocol'
import type { Caution } from '../../src/protocol/screening'
import { comparability, summarise } from '../../src/record/compare'
import type { Session } from '../../src/record/storage'
import { CompareView } from '../../src/ui/CompareView'

const run = suggestProtocol({ modality: 'treadmill', time5k: 1500 })!
const walk = suggestProtocol({ modality: 'walk' })!
const bike = suggestProtocol({ modality: 'bike', ftp: 250 })!

let at = 0
const packets = syntheticRamp().map((rr) => ({ rr: [rr], at: (at += rr) }))
const session = (id: string, protocol?: Protocol, cautions: Caution[] = []): Session => ({
  id,
  name: id,
  startedAt: id === 'a' ? 1e12 : 1.001e12,
  updatedAt: 0,
  finished: true,
  packets,
  ...(protocol ? { test: { protocol, mode: 'full', cautions } } : {}),
})

const render = (sessions: Session[], unit: string) => {
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'hrv-seuils.analyseUnit' ? unit : null) })
  return renderToStaticMarkup(createElement(LangContext.Provider, { value: 'en' }, createElement(CompareView, { sessions, onBack: () => {} })))
}
afterEach(() => vi.unstubAllGlobals())

describe('comparing tests', () => {
  it('finds thresholds and the ramp speed for guided tests', () => {
    const s = summarise(session('a', run))
    expect(s.hrvt1!.hr).toBeLessThan(s.hrvt2!.hr)
    expect(s.hrvt1!.target!.speed).toBeGreaterThan(run.start)
    expect(summarise(session('a')).hrvt1!.target).toBeNull()
  })

  it('gives no thresholds with an irregular rhythm', () => {
    const s = summarise(session('a', run, ['rhythm']))
    expect(s.blocked).toBe(true)
    expect(s.hrvt1).toBeNull()
    expect(s.hrvt2).toBeNull()
  })

  it('tells whether speeds are comparable', () => {
    expect(comparability([session('a', run), session('b', run)])).toBe('same')
    // +0.4 km/h rounded to +0.2 mph is a slower ramp.
    expect(comparability([session('a', run), session('b', withSpeedUnit(run, 'mph'))])).toBe('differentRamp')
    expect(comparability([session('a', walk), session('b', withSpeedUnit(walk, 'mph'))])).toBe('same')
    expect(comparability([session('a', run), session('b', bike)])).toBe('differentType')
    expect(comparability([session('a', run), session('b')])).toBe('differentType')
  })

  it('shows a km/h test and an mph test in the same unit', () => {
    const both = [session('b', withSpeedUnit(run, 'mph')), session('a', run)]
    const cells = (html: string) => html.slice(html.indexOf('<table'), html.indexOf('</table>'))
    const mph = cells(render(both, 'mph'))
    expect(mph).toContain(' mph')
    expect(mph).not.toContain('km/h')
    const kmh = cells(render(both, 'kmh'))
    expect(kmh).toContain(' km/h')
    expect(kmh).not.toContain('mph')
    expect(kmh).toContain('0 bpm') // same heartbeats: no change
  })
})
