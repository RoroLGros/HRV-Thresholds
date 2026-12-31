import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Alpha1Chart } from '../src/ui/charts/Alpha1Chart'

const points = [100, 187].map((x) => ({ x, y: 1, inFit: true, tooltip: [] }))
const draw = (...xs: number[]) =>
  renderToStaticMarkup(
    createElement(Alpha1Chart, { title: '', xLabel: '', points, formatX: String, markers: xs.map((x) => ({ x, label: `m${x}` })) }),
  )
const label = (html: string, x: number) => html.match(new RegExp(`<text class="marker-label"([^>]*)>m${x}<`))?.[1]

describe('threshold labels on the chart', () => {
  it('go to the left of the line near the right edge', () => {
    expect(label(draw(140), 140)).toContain('text-anchor="start"')
    expect(label(draw(185), 185)).toContain('text-anchor="end"')
  })
  it('are not drawn outside the measured range', () => {
    expect(label(draw(185, 195), 195)).toBeUndefined()
  })
})
