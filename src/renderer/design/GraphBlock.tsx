import { compileFormula } from '@shared/whiteboard'
import { parseGraphSpec, type GraphSpec } from '@shared/house-style'

/** Graph colours: first curve blue, second green, key points pink, asymptotes dashed orange. */
const INK = '#212121'
const GRID = '#e3e8ee'
const FIRST = '#1a8cff'
const SECOND = '#00a04a'
const POINT = '#e8457a'
const ASYMPTOTE = '#f08300'

const W = 560
const H = 380
const PAD = { l: 44, r: 28, t: 30, b: 34 }

function niceStep(span: number): number {
  const raw = span / 8
  const p = 10 ** Math.floor(Math.log10(raw))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p
}

/** π multiples as text: π/2, 3π/4, -π. */
function piLabel(value: number, denominator: number): string {
  const n = Math.round((value / Math.PI) * denominator)
  if (n === 0) return '0'
  const g = gcd(Math.abs(n), denominator)
  const top = n / g
  const bottom = denominator / g
  const head = top === 1 ? 'π' : top === -1 ? '-π' : `${top}π`
  return bottom === 1 ? head : `${head}/${bottom}`
}
function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

function fmt(n: number): string {
  return Number(n.toFixed(4)).toString()
}

/** Splits a sampled curve where it jumps (at an asymptote) or leaves the real numbers. */
function curvePaths(
  fn: (x: number) => number,
  [x0, x1]: [number, number],
  sx: (x: number) => number,
  sy: (y: number) => number,
  [ymin, ymax]: [number, number],
): string {
  const n = 600
  const span = ymax - ymin
  let d = ''
  let pen = false
  let last = NaN
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n
    const y = fn(x)
    const ok = Number.isFinite(y) && y > ymin - span * 3 && y < ymax + span * 3
    if (!ok || (pen && Math.abs(y - last) > span * 1.5)) {
      pen = false
      last = y
      if (!ok) continue
    }
    const yy = Math.max(ymin - span, Math.min(ymax + span, y))
    d += `${pen ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy(yy).toFixed(1)}`
    pen = true
    last = y
  }
  return d
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}
type Anchor = 'start' | 'middle' | 'end'
interface Placed {
  x: number
  y: number
  anchor: Anchor
}

/** The box a 12px label occupies when drawn at (x, y) with the given anchor (y is the baseline). */
function labelBox(text: string, x: number, y: number, anchor: Anchor): Box {
  const w = text.length * 6.6 + 4
  const left = anchor === 'start' ? x - 2 : anchor === 'end' ? x - w + 2 : x - w / 2
  return { x: left, y: y - 11, w, h: 14 }
}

/**
 * Picks the candidate spot whose label box crosses the fewest curve samples and earlier labels,
 * so a label such as "(e, 1)" is not drawn on top of the tangent through that point.
 */
function placeLabel(
  text: string,
  candidates: Placed[],
  obstacles: { x: number; y: number }[],
  taken: Box[],
  plot: Box,
): Placed {
  let best = candidates[0] as Placed
  let bestScore = Infinity
  for (const c of candidates) {
    const b = labelBox(text, c.x, c.y, c.anchor)
    let score = 0
    for (const o of obstacles)
      if (o.x > b.x - 2 && o.x < b.x + b.w + 2 && o.y > b.y - 2 && o.y < b.y + b.h + 2) score += 1
    for (const t of taken)
      if (b.x < t.x + t.w && b.x + b.w > t.x && b.y < t.y + t.h && b.y + b.h > t.y) score += 50
    if (
      b.x < plot.x - 20 ||
      b.x + b.w > plot.x + plot.w + 20 ||
      b.y < plot.y - 14 ||
      b.y + b.h > plot.y + plot.h + 4
    )
      score += 40
    if (score < bestScore) {
      bestScore = score
      best = c
    }
  }
  taken.push(labelBox(text, best.x, best.y, best.anchor))
  return best
}

function Graph({ spec }: { spec: GraphSpec }) {
  const [xmin, xmax] = spec.x
  const [ymin, ymax] = spec.y
  const sx = (x: number): number => PAD.l + ((x - xmin) / (xmax - xmin)) * (W - PAD.l - PAD.r)
  const sy = (y: number): number => H - PAD.b - ((y - ymin) / (ymax - ymin)) * (H - PAD.t - PAD.b)
  const ax = Math.max(xmin, Math.min(xmax, 0))
  const ay = Math.max(ymin, Math.min(ymax, 0))

  const xTicks: { v: number; label: string }[] = []
  if (spec.piTicks) {
    const span = (xmax - xmin) / Math.PI
    const denominator = span > 6 ? 1 : span > 2 ? 2 : 4
    const step = Math.PI / denominator
    for (let v = Math.ceil(xmin / step) * step; v <= xmax + 1e-9; v += step)
      if (Math.abs(v) > 1e-9) xTicks.push({ v, label: piLabel(v, denominator) })
  } else {
    const step = niceStep(xmax - xmin)
    for (let v = Math.ceil(xmin / step) * step; v <= xmax + 1e-9; v += step)
      if (Math.abs(v) > 1e-9) xTicks.push({ v, label: fmt(v) })
  }
  const yStep = niceStep(ymax - ymin)
  const yTicks: number[] = []
  for (let v = Math.ceil(ymin / yStep) * yStep; v <= ymax + 1e-9; v += yStep)
    if (Math.abs(v) > 1e-9) yTicks.push(v)

  // Curve samples on screen, so labels can keep clear of the lines.
  const plot: Box = { x: PAD.l, y: PAD.t, w: W - PAD.l - PAD.r, h: H - PAD.t - PAD.b }
  const fns = spec.curves.map((c) => compileFormula(c.fn))
  const obstacles: { x: number; y: number }[] = []
  spec.curves.forEach((c, i) => {
    const fn = fns[i]
    if (!fn) return
    const lo = Math.max(xmin, c.domain?.[0] ?? xmin)
    const hi = Math.min(xmax, c.domain?.[1] ?? xmax)
    for (let k = 0; k <= 240; k++) {
      const x = lo + ((hi - lo) * k) / 240
      const y = fn(x)
      if (Number.isFinite(y) && y >= ymin && y <= ymax) obstacles.push({ x: sx(x), y: sy(y) })
    }
  })
  const taken: Box[] = spec.points.map((p) => ({ x: sx(p.x) - 5, y: sy(p.y) - 5, w: 10, h: 10 }))
  const pointLabels = spec.points.map((p) => {
    if (!p.label) return null
    const px = sx(p.x)
    const py = sy(p.y)
    return placeLabel(
      prettyLabel(p.label),
      [
        { x: px + 8, y: py - 8, anchor: 'start' },
        { x: px - 8, y: py - 8, anchor: 'end' },
        { x: px + 8, y: py + 17, anchor: 'start' },
        { x: px - 8, y: py + 17, anchor: 'end' },
        { x: px + 10, y: py + 4, anchor: 'start' },
        { x: px - 10, y: py + 4, anchor: 'end' },
        { x: px, y: py - 10, anchor: 'middle' },
        { x: px, y: py + 19, anchor: 'middle' },
      ],
      obstacles,
      taken,
      plot,
    )
  })
  const curveLabels = spec.curves.map((c, i) => {
    if (!c.label) return null
    const fn = fns[i]
    const text = prettyLabel(c.label)
    const candidates: Placed[] = []
    if (fn) {
      const lo = Math.max(xmin, c.domain?.[0] ?? xmin)
      const hi = Math.min(xmax, c.domain?.[1] ?? xmax)
      for (const t of [0.9, 0.78, 0.66, 0.54, 0.42, 0.3, 0.18]) {
        const x = lo + (hi - lo) * t
        const y = fn(x)
        if (!Number.isFinite(y) || y < ymin || y > ymax) continue
        candidates.push({ x: sx(x), y: sy(y) - 12, anchor: 'middle' })
        candidates.push({ x: sx(x), y: sy(y) + 22, anchor: 'middle' })
      }
    }
    candidates.push(
      { x: W - PAD.r - 4, y: PAD.t + 14 + i * 16, anchor: 'end' },
      { x: PAD.l + 4, y: PAD.t + 14 + i * 16, anchor: 'start' },
      { x: W - PAD.r - 4, y: H - PAD.b - 8 - i * 16, anchor: 'end' },
    )
    return placeLabel(text, candidates, obstacles, taken, plot)
  })

  const clip = `graph-clip-${Math.round(xmin * 97 + xmax * 13 + ymin * 7 + ymax)}`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={spec.title ?? 'Graph'}>
      <defs>
        <clipPath id={clip}>
          <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} />
        </clipPath>
        <marker
          id="graph-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill={INK} />
        </marker>
      </defs>
      {xTicks.map((t) => (
        <line key={`gx${t.v}`} x1={sx(t.v)} x2={sx(t.v)} y1={PAD.t} y2={H - PAD.b} stroke={GRID} />
      ))}
      {yTicks.map((v) => (
        <line key={`gy${v}`} x1={PAD.l} x2={W - PAD.r} y1={sy(v)} y2={sy(v)} stroke={GRID} />
      ))}
      <line
        x1={PAD.l - 6}
        x2={W - PAD.r + 12}
        y1={sy(ay)}
        y2={sy(ay)}
        stroke={INK}
        strokeWidth={1.6}
        markerEnd="url(#graph-arrow)"
      />
      <line
        x1={sx(ax)}
        x2={sx(ax)}
        y1={H - PAD.b + 6}
        y2={PAD.t - 12}
        stroke={INK}
        strokeWidth={1.6}
        markerEnd="url(#graph-arrow)"
      />
      <text x={W - PAD.r + 16} y={sy(ay) + 4} className="graph-axis">
        x
      </text>
      <text x={sx(ax) + 8} y={PAD.t - 10} className="graph-axis">
        y
      </text>
      {xTicks.map((t) => (
        <text
          key={`tx${t.v}`}
          x={sx(t.v)}
          y={sy(ay) + 16}
          textAnchor="middle"
          className="graph-tick"
        >
          {t.label}
        </text>
      ))}
      {yTicks.map((v) => (
        <text key={`ty${v}`} x={sx(ax) - 6} y={sy(v) + 4} textAnchor="end" className="graph-tick">
          {fmt(v)}
        </text>
      ))}
      <g clipPath={`url(#${clip})`}>
        {spec.asymptotes.map((a, i) =>
          'x' in a ? (
            <line
              key={`a${i}`}
              x1={sx(a.x)}
              x2={sx(a.x)}
              y1={PAD.t}
              y2={H - PAD.b}
              stroke={ASYMPTOTE}
              strokeWidth={1.6}
              strokeDasharray="6 5"
            />
          ) : (
            <line
              key={`a${i}`}
              x1={PAD.l}
              x2={W - PAD.r}
              y1={sy(a.y)}
              y2={sy(a.y)}
              stroke={ASYMPTOTE}
              strokeWidth={1.6}
              strokeDasharray="6 5"
            />
          ),
        )}
        {spec.curves.map((c, i) => {
          const fn = fns[i]
          if (!fn) return null
          const lo = Math.max(xmin, c.domain?.[0] ?? xmin)
          const hi = Math.min(xmax, c.domain?.[1] ?? xmax)
          return (
            <path
              key={`c${i}`}
              d={curvePaths(fn, [lo, hi], sx, sy, [ymin, ymax])}
              fill="none"
              stroke={c.second || i > 0 ? SECOND : FIRST}
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={c.dashed ? '7 6' : undefined}
            />
          )
        })}
      </g>
      {spec.asymptotes.map((a, i) =>
        a.label ? (
          <text
            key={`al${i}`}
            x={'x' in a ? sx(a.x) + 5 : W - PAD.r - 4}
            y={'x' in a ? PAD.t + 12 : sy(a.y) - 6}
            textAnchor={'x' in a ? 'start' : 'end'}
            className="graph-label"
            fill={ASYMPTOTE}
          >
            {prettyLabel(a.label)}
          </text>
        ) : null,
      )}
      {spec.points.map((p, i) => (
        <g key={`p${i}`}>
          <circle
            cx={sx(p.x)}
            cy={sy(p.y)}
            r={4.6}
            fill={p.open ? '#fff' : POINT}
            stroke={POINT}
            strokeWidth={2}
          />
          {p.label ? (
            <text
              x={pointLabels[i]?.x ?? sx(p.x) + 8}
              y={pointLabels[i]?.y ?? sy(p.y) - 8}
              textAnchor={pointLabels[i]?.anchor ?? 'start'}
              className="graph-label"
              fill={POINT}
            >
              {prettyLabel(p.label)}
            </text>
          ) : null}
        </g>
      ))}
      {spec.curves.map((c, i) => {
        const at = curveLabels[i]
        return at ? (
          <text
            key={`cl${i}`}
            x={at.x}
            y={at.y}
            textAnchor={at.anchor}
            className="graph-label"
            fill={c.second || i > 0 ? SECOND : FIRST}
          >
            {prettyLabel(c.label)}
          </text>
        ) : null
      })}
    </svg>
  )
}

/** A ```graph block from generated notes or solutions, drawn in the house graph style. */
const SUPERSCRIPT: Record<string, string> = { '2': '²', '3': '³', '-1': '⁻¹' }

/** Labels are plain text: show "log_e(x)", "x^2" and "pi" the way they print. */
function prettyLabel(label: string | undefined): string {
  return (label ?? '')
    .replace(/log_e/g, 'logₑ')
    .replace(/\^\(?(-1|2|3)\)?/g, (_, p: string) => SUPERSCRIPT[p] ?? p)
    .replace(/\bpi\b/g, 'π')
    .replace(/sqrt\(([^()]*)\)/g, '√($1)')
}

export function GraphBlock({ code }: { code: string }) {
  const spec = parseGraphSpec(code)
  if (!spec) return <pre>{code}</pre>
  return (
    <figure className="atlas-graph">
      {spec.title ? <figcaption>{spec.title}</figcaption> : null}
      <Graph spec={spec} />
    </figure>
  )
}
