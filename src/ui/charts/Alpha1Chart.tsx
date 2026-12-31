// Scatter chart of DFA-alpha1 against one x variable (heart rate or time).
// Also used for the breathing rate (other axis label, no reference lines).
//
// Drawn in plain SVG (no chart library):
//  - one dot per 2-min window: blue if used for the fit, gray otherwise
//  - the regression line (orange) over the fitted segment
//  - reference lines at alpha1 = 0.75 (HRVT1) and 0.50 (HRVT2), labelled
//  - optional vertical markers at the thresholds and a shaded segment
// Hover / arrow keys show a tooltip for the nearest window.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

export interface ChartPoint {
  x: number
  y: number
  inFit: boolean
  /** Lines shown in the tooltip (already formatted). */
  tooltip: string[]
}

export interface Marker {
  x: number
  label: string
}

interface Props {
  title: string
  xLabel: string
  points: ChartPoint[]
  formatX: (x: number) => string
  /** Regression line alpha1 = a + b·x, drawn between x0 and x1. */
  fit?: { a: number; b: number; x0: number; x1: number } | null
  markers?: Marker[]
  shade?: { x0: number; x1: number } | null
  /** Without it: no reference lines. */
  refLabels?: { hrvt1: string; hrvt2: string }
  yLabel?: string
}

const H = 260
/** Room needed on the right of a marker for its label (3 digits). */
const LABEL_W = 34
const M = { top: 20, right: 14, bottom: 40, left: 44 }

/** Measures the real width of the chart so text keeps its size (no SVG scaling). */
function useWidth(ref: React.RefObject<HTMLDivElement | null>, fallback = 400) {
  const [w, setW] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return w
}

function niceTicks(min: number, max: number, count = 6): number[] {
  const span = max - min || 1
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? mag * 10
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(10)))
  return out
}

export function Alpha1Chart({ title, xLabel, points, formatX, fit, markers = [], shade, refLabels, yLabel = 'DFA-α1' }: Props) {
  const [active, setActive] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const W = useWidth(frameRef)

  const { sx, sy, xTicks, yTicks } = useMemo(() => {
    const xs = points.map((p) => p.x)
    const xMin = Math.min(...xs)
    const xMax = Math.max(...xs)
    const yMax = Math.max(refLabels ? 1.4 : 1, ...points.map((p) => p.y))
    const sx = (x: number) => M.left + ((x - xMin) / (xMax - xMin || 1)) * (W - M.left - M.right)
    const sy = (y: number) => M.top + (1 - y / yMax) * (H - M.top - M.bottom)
    return { sx, sy, xTicks: niceTicks(xMin, xMax, Math.max(3, Math.floor(W / 90))), yTicks: niceTicks(0, yMax, 5) }
  }, [points, W, refLabels])

  const nearest = (clientX: number, clientY: number) => {
    const rect = svgRef.current!.getBoundingClientRect()
    const px = ((clientX - rect.left) / rect.width) * W
    const py = ((clientY - rect.top) / rect.height) * H
    let best = 0
    let bestD = Infinity
    points.forEach((p, i) => {
      const d = (sx(p.x) - px) ** 2 + 0.3 * (sy(p.y) - py) ** 2
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    return best
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') setActive((a) => Math.min(points.length - 1, (a ?? -1) + 1))
    else if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? 1) - 1))
    else return
    e.preventDefault()
  }

  const p = active !== null ? points[active] : null

  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <div className="chart-frame" ref={frameRef}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          role="img"
          aria-label={title}
          tabIndex={0}
          onPointerMove={(e: PointerEvent) => setActive(nearest(e.clientX, e.clientY))}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          {/* grid + axes */}
          {yTicks.map((v) => (
            <g key={`y${v}`}>
              <line className="grid" x1={M.left} x2={W - M.right} y1={sy(v)} y2={sy(v)} />
              <text className="tick" x={M.left - 6} y={sy(v)} textAnchor="end" dominantBaseline="middle">
                {v.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              </text>
            </g>
          ))}
          {xTicks.map((v) => (
            <text key={`x${v}`} className="tick" x={sx(v)} y={H - M.bottom + 16} textAnchor="middle">
              {formatX(v)}
            </text>
          ))}
          <text className="axis-label" x={(M.left + W - M.right) / 2} y={H - 6} textAnchor="middle">
            {xLabel}
          </text>
          <text className="axis-label" x={12} y={M.top + (H - M.top - M.bottom) / 2} textAnchor="middle" transform={`rotate(-90 12 ${M.top + (H - M.top - M.bottom) / 2})`}>
            {yLabel}
          </text>

          {shade && <rect className="shade" x={sx(shade.x0)} width={Math.max(0, sx(shade.x1) - sx(shade.x0))} y={M.top} height={H - M.top - M.bottom} />}

          {/* reference lines */}
          {(refLabels
            ? [
                [0.75, refLabels.hrvt1],
                [0.5, refLabels.hrvt2],
              ]
            : []
          ).map(([v, label]) => (
            <g key={label as string}>
              <line className="ref" x1={M.left} x2={W - M.right} y1={sy(v as number)} y2={sy(v as number)} />
              <text className="ref-label" x={M.left + 6} y={sy(v as number) - 5}>
                {label}
              </text>
            </g>
          ))}

          {/* Markers outside the measured range (extrapolated) are not drawn; labels flip near the right edge. */}
          {markers.filter((m) => sx(m.x) >= M.left && sx(m.x) <= W - M.right).map((m, i) => (
            <g key={m.label}>
              <line className="marker" x1={sx(m.x)} x2={sx(m.x)} y1={M.top} y2={H - M.bottom} />
              <text
                className="marker-label"
                x={sx(m.x) + (sx(m.x) + LABEL_W > W ? -4 : 4)}
                y={M.top + 12 + 14 * i}
                textAnchor={sx(m.x) + LABEL_W > W ? 'end' : 'start'}
              >
                {m.label}
              </text>
            </g>
          ))}

          {/* points: out-of-fit first, so fitted points sit on top */}
          {points.map((pt, i) =>
            pt.inFit ? null : <circle key={i} className="pt pt-out" cx={sx(pt.x)} cy={sy(pt.y)} r={3} />,
          )}
          {points.map((pt, i) =>
            pt.inFit ? <circle key={i} className="pt pt-in" cx={sx(pt.x)} cy={sy(pt.y)} r={3.5} /> : null,
          )}

          {fit && <line className="fit" x1={sx(fit.x0)} x2={sx(fit.x1)} y1={sy(fit.a + fit.b * fit.x0)} y2={sy(fit.a + fit.b * fit.x1)} />}

          {p && (
            <g>
              <line className="crosshair" x1={sx(p.x)} x2={sx(p.x)} y1={M.top} y2={H - M.bottom} />
              <circle className="pt-active" cx={sx(p.x)} cy={sy(p.y)} r={5} />
            </g>
          )}
        </svg>
        {p && (
          <div
            className="tooltip"
            style={{
              left: `${(sx(p.x) / W) * 100}%`,
              top: `${(sy(p.y) / H) * 100}%`,
              transform: `translate(${sx(p.x) > W * 0.6 ? 'calc(-100% - 12px)' : '12px'}, -50%)`,
            }}
          >
            {p.tooltip.map((line, i) => (i === 0 ? <strong key={i}>{line}</strong> : <span key={i}>{line}</span>))}
          </div>
        )}
      </div>
    </figure>
  )
}
