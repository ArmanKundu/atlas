import { useMemo } from 'react'
import {
  SVG_ATTRIBUTES,
  SVG_ELEMENTS,
  leastSquares,
  niceAxis,
  parseChartSpec,
  parseNetworkSpec,
  safeSvgValue,
  type ChartSpec,
  type NetworkSpec,
} from '@shared/figures'

/**
 * Exam-style figures drawn from fenced blocks: data charts, networks and free SVG diagrams. Black
 * ink on white with a light grid, Arial labels, like the figures in printed exam papers.
 */
const INK = '#111'
const GRID = '#d4d4d4'
const SHADE = ['#bdbdbd', '#6e6e6e', '#e6e6e6', '#424242']
const DASH: Record<string, string | undefined> = {
  solid: undefined,
  dashed: '7 5',
  dotted: '2 4',
}

function fmt(n: number): string {
  return Number(n.toFixed(4)).toLocaleString('en-AU').replace(/,/g, ' ')
}

function Unreadable({ what }: { what: string }) {
  return <p className="atlas-figure-error">This {what} could not be drawn.</p>
}

/* ---------- Charts ---------- */

const CW = 560
const CH = 360
const CP = { l: 62, r: 18, t: 26, b: 56 }

function Chart({ spec }: { spec: ChartSpec }) {
  const categorical = spec.type === 'bar' || spec.type === 'column'
  const plotW = CW - CP.l - CP.r
  const plotH = CH - CP.t - CP.b

  // Value ranges.
  const xs: number[] = []
  const ys: number[] = [0]
  for (const s of spec.series)
    for (const [x, y] of s.points) {
      xs.push(x)
      ys.push(y)
    }
  for (const b of spec.bins) {
    xs.push(b.from, b.to)
    ys.push(b.count)
  }
  for (const b of spec.bars) ys.push(b.value)
  const yAxis = niceAxis(Math.min(...ys), Math.max(...ys), spec.y)
  const xAxis = niceAxis(xs.length ? Math.min(...xs) : 0, xs.length ? Math.max(...xs) : 1, spec.x)
  const sx = (v: number): number => CP.l + ((v - xAxis.min) / (xAxis.max - xAxis.min)) * plotW
  const sy = (v: number): number =>
    CP.t + plotH - ((v - yAxis.min) / (yAxis.max - yAxis.min)) * plotH

  const yTicks: number[] = []
  for (let v = yAxis.min; v <= yAxis.max + yAxis.step / 1e6; v += yAxis.step) yTicks.push(v)
  const xTicks: number[] = []
  if (!categorical)
    for (let v = xAxis.min; v <= xAxis.max + xAxis.step / 1e6; v += xAxis.step) xTicks.push(v)

  const slot = categorical ? plotW / Math.max(1, spec.bars.length) : 0
  const named = spec.series.filter((s) => s.name)

  return (
    <svg
      viewBox={`0 0 ${CW} ${CH + (named.length > 1 ? 22 : 0)}`}
      role="img"
      aria-label={spec.title || 'Chart'}
    >
      {spec.title ? (
        <text x={CW / 2} y={14} textAnchor="middle" fontSize={13} fontWeight={700} fill={INK}>
          {spec.title}
        </text>
      ) : null}
      {spec.grid
        ? yTicks.map((v) => (
            <line key={`gy${v}`} x1={CP.l} x2={CP.l + plotW} y1={sy(v)} y2={sy(v)} stroke={GRID} />
          ))
        : null}
      {spec.grid && !categorical
        ? xTicks.map((v) => (
            <line key={`gx${v}`} x1={sx(v)} x2={sx(v)} y1={CP.t} y2={CP.t + plotH} stroke={GRID} />
          ))
        : null}

      {/* Bars */}
      {categorical
        ? spec.bars.map((b, i) => {
            const x = CP.l + i * slot + slot * 0.18
            const w = slot * 0.64
            return (
              <g key={b.label}>
                <rect
                  x={x}
                  y={Math.min(sy(b.value), sy(0))}
                  width={w}
                  height={Math.abs(sy(0) - sy(b.value))}
                  fill={SHADE[0]}
                  stroke={INK}
                  strokeWidth={1}
                />
                <text
                  x={x + w / 2}
                  y={CP.t + plotH + 16}
                  textAnchor="middle"
                  fontSize={11}
                  fill={INK}
                >
                  {b.label}
                </text>
              </g>
            )
          })
        : null}
      {spec.type === 'histogram'
        ? spec.bins.map((b) => (
            <rect
              key={`${b.from}-${b.to}`}
              x={sx(b.from)}
              y={sy(b.count)}
              width={Math.max(0, sx(b.to) - sx(b.from))}
              height={Math.max(0, sy(0) - sy(b.count))}
              fill={SHADE[0]}
              stroke={INK}
              strokeWidth={1}
            />
          ))
        : null}

      {/* Lines and points */}
      {spec.series.map((s, i) => {
        const pts = [...s.points].sort((a, b) => a[0] - b[0])
        const showLine = spec.type === 'line' && s.style !== 'none'
        const showMarkers = spec.type === 'scatter' || s.markers
        const fit = s.fit ? leastSquares(s.points) : null
        return (
          <g key={i}>
            {showLine && pts.length > 1 ? (
              <polyline
                points={pts.map(([x, y]) => `${sx(x)},${sy(y)}`).join(' ')}
                fill="none"
                stroke={INK}
                strokeWidth={1.8}
                strokeDasharray={DASH[i > 0 && s.style === 'solid' ? 'dashed' : s.style]}
              />
            ) : null}
            {showMarkers
              ? s.points.map(([x, y], j) =>
                  i % 2 === 0 ? (
                    <circle key={j} cx={sx(x)} cy={sy(y)} r={3.2} fill={INK} />
                  ) : (
                    <rect
                      key={j}
                      x={sx(x) - 3}
                      y={sy(y) - 3}
                      width={6}
                      height={6}
                      fill="#fff"
                      stroke={INK}
                    />
                  ),
                )
              : null}
            {fit ? (
              <line
                x1={sx(xAxis.min)}
                x2={sx(xAxis.max)}
                y1={sy(fit.a + fit.b * xAxis.min)}
                y2={sy(fit.a + fit.b * xAxis.max)}
                stroke={INK}
                strokeWidth={1.4}
              />
            ) : null}
          </g>
        )
      })}

      {/* Axes */}
      <line
        x1={CP.l}
        x2={CP.l + plotW}
        y1={sy(Math.max(yAxis.min, 0))}
        y2={sy(Math.max(yAxis.min, 0))}
        stroke={INK}
        strokeWidth={1.2}
      />
      <line x1={CP.l} x2={CP.l} y1={CP.t} y2={CP.t + plotH} stroke={INK} strokeWidth={1.2} />
      {yTicks.map((v) => (
        <text key={`ty${v}`} x={CP.l - 6} y={sy(v) + 4} textAnchor="end" fontSize={11} fill={INK}>
          {fmt(v)}
        </text>
      ))}
      {xTicks.map((v) => (
        <text
          key={`tx${v}`}
          x={sx(v)}
          y={CP.t + plotH + 16}
          textAnchor="middle"
          fontSize={11}
          fill={INK}
        >
          {fmt(v)}
        </text>
      ))}
      <text x={CP.l + plotW / 2} y={CH - 12} textAnchor="middle" fontSize={12} fill={INK}>
        {spec.x.label}
      </text>
      <text
        x={14}
        y={CP.t + plotH / 2}
        textAnchor="middle"
        fontSize={12}
        fill={INK}
        transform={`rotate(-90 14 ${CP.t + plotH / 2})`}
      >
        {spec.y.label}
      </text>
      {named.length > 1
        ? named.map((s, i) => (
            <g
              key={`legend${i}`}
              transform={`translate(${CP.l + plotW / 2 - (named.length * 130) / 2 + i * 130} ${CH + 8})`}
            >
              <line
                x1={0}
                x2={22}
                y1={0}
                y2={0}
                stroke={INK}
                strokeWidth={1.8}
                strokeDasharray={DASH[s.style === 'none' ? 'solid' : s.style]}
              />
              <text x={28} y={4} fontSize={11} fill={INK}>
                {s.name}
              </text>
            </g>
          ))
        : null}
    </svg>
  )
}

export function ChartBlock({ code }: { code: string }) {
  const spec = useMemo(() => parseChartSpec(code), [code])
  if (!spec) return <Unreadable what="chart" />
  return (
    <figure className="atlas-figure">
      <Chart spec={spec} />
    </figure>
  )
}

/* ---------- Networks ---------- */

/** Approximate width of a 12px edge label, with a little padding. */
const labelWidth = (text: string | number): number => String(text).length * 7 + 8

function Network({ spec }: { spec: NetworkSpec }) {
  const W = 520
  const H = Math.round(W * spec.aspect)
  const pad = 30
  const at = new Map(
    spec.nodes.map((n) => [
      n.id,
      {
        x: pad + (n.x / 100) * (W - 2 * pad),
        y: pad + (n.y / 100) * (H - 2 * pad),
        label: n.label ?? n.id,
      },
    ]),
  )
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Network">
      <defs>
        <marker
          id="net-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill={INK} />
        </marker>
      </defs>
      {spec.edges.map((e, i) => {
        const a = at.get(e.from)
        const b = at.get(e.to)
        if (!a || !b) return null
        const dx = b.x - a.x
        const dy = b.y - a.y
        const len = Math.hypot(dx, dy) || 1
        // Control point for a bent edge, and the label spot on the curve.
        const cx = (a.x + b.x) / 2 - (dy / len) * e.curve * len
        const cy = (a.y + b.y) / 2 + (dx / len) * e.curve * len
        const mx = (a.x + 2 * cx + b.x) / 4
        const my = (a.y + 2 * cy + b.y) / 4
        // Stop arrows short of the vertex dot.
        const end = e.directed ? { x: b.x - (dx / len) * 7, y: b.y - (dy / len) * 7 } : b
        return (
          <g key={i}>
            <path
              d={`M${a.x} ${a.y} Q${cx} ${cy} ${end.x} ${end.y}`}
              fill="none"
              stroke={INK}
              strokeWidth={1.4}
              markerEnd={e.directed ? 'url(#net-arrow)' : undefined}
            />
            {e.weight !== undefined ? (
              <g>
                {/* Sized to the label, so "A, 3" style activity labels are not struck through. */}
                <rect
                  x={mx - labelWidth(e.weight) / 2}
                  y={my - 9}
                  width={labelWidth(e.weight)}
                  height={16}
                  fill="#fff"
                />
                <text x={mx} y={my + 4} textAnchor="middle" fontSize={12} fill={INK}>
                  {e.weight}
                </text>
              </g>
            ) : null}
          </g>
        )
      })}
      {[...at.values()].map((n) => (
        <g key={n.label}>
          <circle cx={n.x} cy={n.y} r={4} fill={INK} />
          <text
            x={n.x + 7}
            y={n.y - 7}
            fontSize={13}
            fill={INK}
            stroke="#fff"
            strokeWidth={4}
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            {n.label}
          </text>
        </g>
      ))}
    </svg>
  )
}

export function NetworkBlock({ code }: { code: string }) {
  const spec = useMemo(() => parseNetworkSpec(code), [code])
  if (!spec) return <Unreadable what="network" />
  return (
    <figure className="atlas-figure">
      <Network spec={spec} />
    </figure>
  )
}

/* ---------- Free SVG diagrams ---------- */

/** Keeps only drawing elements and attributes; drops scripts, events and outside links. */
function sanitizeSvg(source: string): string | null {
  if (typeof DOMParser === 'undefined') return null
  const doc = new DOMParser().parseFromString(source.trim(), 'image/svg+xml')
  const root = doc.documentElement
  if (root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return null
  const clean = (el: Element): void => {
    for (const child of [...el.children]) {
      if (!SVG_ELEMENTS.has(child.nodeName.toLowerCase())) child.remove()
      else clean(child)
    }
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      if (!SVG_ATTRIBUTES.has(name) || !safeSvgValue(name, attr.value))
        el.removeAttribute(attr.name)
    }
  }
  clean(root)
  if (!root.getAttribute('viewBox') && !root.getAttribute('viewbox')) {
    const w = Number(root.getAttribute('width')) || 520
    const h = Number(root.getAttribute('height')) || 320
    root.setAttribute('viewBox', `0 0 ${w} ${h}`)
  }
  root.removeAttribute('width')
  root.removeAttribute('height')
  return new XMLSerializer().serializeToString(root)
}

export function DiagramBlock({ code }: { code: string }) {
  const svg = useMemo(() => sanitizeSvg(code), [code])
  if (!svg) return <Unreadable what="diagram" />
  return <figure className="atlas-figure" dangerouslySetInnerHTML={{ __html: svg }} />
}
