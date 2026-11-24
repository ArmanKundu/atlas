import { parseEnergySpec, type EnergySpec } from '@shared/house-style'

/**
 * An energy profile diagram, drawn in the house style: the reaction path blue, reactants and
 * products green, ΔH and Ea as pink bracket arrows, guide lines dashed orange, and the transition
 * state purple with a pink dot. A catalysed path, when given, is dashed green under the first.
 */
const INK = '#212121'
const PATH = '#1a8cff'
const CATALYSED = '#00a04a'
const LEVEL = '#00a04a'
const ARROW = '#e8457a'
const GUIDE = '#f08300'
const PEAK = '#8e4fa8'

const W = 560
const H = 380
const PAD = { l: 64, r: 150, t: 34, b: 46 }

function Diagram({ spec }: { spec: EnergySpec }) {
  const values = [spec.reactants, spec.products, spec.peak, spec.catalysedPeak ?? spec.peak]
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const span = hi - lo || 1
  const y0 = lo - span * 0.12
  const y1 = hi + span * 0.22
  const sy = (v: number): number => H - PAD.b - ((v - y0) / (y1 - y0)) * (H - PAD.t - PAD.b)
  const left = PAD.l
  const right = W - PAD.r
  const xa = left + (right - left) * 0.18
  const xp = left + (right - left) * 0.5
  const xb = left + (right - left) * 0.82

  /** Flat reactants, a smooth hump to the peak, flat products. */
  const path = (peak: number): string => {
    const r = sy(spec.reactants)
    const p = sy(peak)
    const q = sy(spec.products)
    return [
      `M${left + 8} ${r}`,
      `L${xa} ${r}`,
      `C${xa + (xp - xa) * 0.55} ${r} ${xp - (xp - xa) * 0.45} ${p} ${xp} ${p}`,
      `C${xp + (xb - xp) * 0.45} ${p} ${xb - (xb - xp) * 0.55} ${q} ${xb} ${q}`,
      `L${right - 8} ${q}`,
    ].join(' ')
  }

  const dh = spec.products - spec.reactants
  const exo = dh < 0
  const bracket = (x: number, from: number, to: number, label: string, side: 'left' | 'right') => (
    <g>
      <line
        x1={x}
        x2={x}
        y1={sy(from)}
        y2={sy(to)}
        stroke={ARROW}
        strokeWidth={2}
        markerEnd="url(#energy-arrow)"
      />
      <text
        x={side === 'right' ? x + 8 : x - 8}
        y={(sy(from) + sy(to)) / 2 + 4}
        textAnchor={side === 'right' ? 'start' : 'end'}
        className="graph-label"
        fill={ARROW}
      >
        {label}
      </text>
    </g>
  )

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={spec.title ?? 'Energy profile diagram'}>
      <defs>
        <marker
          id="energy-axis"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill={INK} />
        </marker>
        <marker
          id="energy-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill={ARROW} />
        </marker>
      </defs>
      {/* Axes */}
      <line
        x1={left}
        x2={left}
        y1={H - PAD.b}
        y2={PAD.t - 14}
        stroke={INK}
        strokeWidth={1.6}
        markerEnd="url(#energy-axis)"
      />
      <line
        x1={left}
        x2={right + 40}
        y1={H - PAD.b}
        y2={H - PAD.b}
        stroke={INK}
        strokeWidth={1.6}
        markerEnd="url(#energy-axis)"
      />
      <text
        x={18}
        y={(PAD.t + H - PAD.b) / 2}
        textAnchor="middle"
        className="graph-label"
        fill={INK}
        transform={`rotate(-90 18 ${(PAD.t + H - PAD.b) / 2})`}
      >
        {spec.yLabel}
      </text>
      <text
        x={(left + right) / 2}
        y={H - 14}
        textAnchor="middle"
        className="graph-label"
        fill={INK}
      >
        {spec.xLabel}
      </text>

      {/* Guide lines from each level */}
      {[spec.reactants, spec.products, spec.peak].map((v, i) => (
        <line
          key={`g${i}`}
          x1={i === 1 ? xb : left}
          x2={i === 2 ? xp : i === 0 ? right - 40 : right - 8}
          y1={sy(v)}
          y2={sy(v)}
          stroke={GUIDE}
          strokeWidth={1.3}
          strokeDasharray="5 5"
          opacity={0.9}
        />
      ))}

      {/* The reaction path, and the catalysed one */}
      {spec.catalysedPeak !== undefined ? (
        <path
          d={path(spec.catalysedPeak)}
          fill="none"
          stroke={CATALYSED}
          strokeWidth={2.4}
          strokeDasharray="7 6"
          strokeLinecap="round"
        />
      ) : null}
      <path d={path(spec.peak)} fill="none" stroke={PATH} strokeWidth={2.8} strokeLinecap="round" />

      {/* Levels */}
      <text x={left + 10} y={sy(spec.reactants) - 8} className="graph-label" fill={LEVEL}>
        {spec.reactantsLabel}
      </text>
      <text
        x={right - 10}
        y={sy(spec.products) + (exo ? 18 : -8)}
        textAnchor="end"
        className="graph-label"
        fill={LEVEL}
      >
        {spec.productsLabel}
      </text>

      {/* Transition state */}
      <circle cx={xp} cy={sy(spec.peak)} r={4.5} fill={ARROW} />
      <text x={xp} y={sy(spec.peak) - 12} textAnchor="middle" className="graph-label" fill={PEAK}>
        {spec.peakLabel}
      </text>

      {/* Ea from reactants to the peak, ΔH from reactants to products */}
      {spec.showEa
        ? bracket(xa + (xp - xa) * 0.35, spec.reactants, spec.peak, spec.eaLabel, 'left')
        : null}
      {spec.showDeltaH
        ? bracket(right - 26, spec.reactants, spec.products, spec.dhLabel, 'right')
        : null}
      {spec.catalysedPeak !== undefined ? (
        <g>
          <line
            x1={right - 6}
            x2={right + 22}
            y1={PAD.t + 4}
            y2={PAD.t + 4}
            stroke={CATALYSED}
            strokeWidth={2.4}
            strokeDasharray="7 6"
          />
          <text x={right + 28} y={PAD.t + 8} className="graph-label" fill={CATALYSED}>
            {spec.catalysedLabel}
          </text>
        </g>
      ) : null}
    </svg>
  )
}

/** A ```energy block from generated notes or solutions. */
export function EnergyBlock({ code }: { code: string }) {
  const spec = parseEnergySpec(code)
  if (!spec) return <pre>{code}</pre>
  return (
    <figure className="atlas-graph">
      {spec.title ? <figcaption>{spec.title}</figcaption> : null}
      <Diagram spec={spec} />
    </figure>
  )
}
