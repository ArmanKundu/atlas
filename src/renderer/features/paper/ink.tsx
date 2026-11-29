import type { ReactNode } from 'react'
import type { Annotation } from '@shared/models'

/**
 * Drawing maths shared by the page layer, the eraser and the annotated-copy export. Everything is
 * in "page units": x from 0 to 1000 across the page, y from 0 to 1000 × (height / width) down it.
 */

export type InkKind = Annotation['kind']
export type Size = 0 | 1 | 2

/** Stroke widths (or font sizes for text) for the small, medium and large sizes. */
const WIDTHS: Partial<Record<InkKind, [number, number, number]>> = {
  pen: [1.6, 2.6, 5],
  marker: [8, 14, 24],
  line: [1.6, 2.6, 5],
  arrow: [1.6, 2.6, 5],
  rect: [1.6, 2.6, 5],
  ellipse: [1.6, 2.6, 5],
  text: [18, 26, 38],
}

export const SIZED_KINDS = Object.keys(WIDTHS) as InkKind[]

export function widthFor(kind: InkKind, size: Size): number {
  return WIDTHS[kind]?.[size] ?? 2.6
}

/** The saved width, or the medium size for annotations made before widths existed. */
export function widthOf(a: Pick<Annotation, 'kind' | 'width'>): number {
  return a.width ?? widthFor(a.kind, 1)
}

/** A4 is 21 cm wide; used for the ruler's read-out. */
export const PAGE_CM = 21

export function lengthCm(x1: number, y1: number, x2: number, y2: number): string {
  return `${((Math.hypot(x2 - x1, y2 - y1) / 1000) * PAGE_CM).toFixed(1)} cm`
}

/** Snaps the end of a line to the nearest 15° so rulers draw true horizontals and verticals. */
export function snapAngle(x1: number, y1: number, x2: number, y2: number): [number, number] {
  const len = Math.hypot(x2 - x1, y2 - y1)
  const step = Math.PI / 12
  const angle = Math.round(Math.atan2(y2 - y1, x2 - x1) / step) * step
  return [x1 + len * Math.cos(angle), y1 + len * Math.sin(angle)]
}

/** The two short strokes of an arrowhead at (x2, y2). */
export function arrowHead(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
): [number, number][] {
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const len = 10 + width * 3
  return [-0.45, 0.45].map(
    (d) => [x2 - len * Math.cos(angle + d), y2 - len * Math.sin(angle + d)] as [number, number],
  )
}

function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax
  const dy = by - ay
  const t =
    dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/** Whether the eraser at (x, y), in page units, touches the annotation. */
export function hits(a: Annotation, x: number, y: number, ratio: number): boolean {
  const H = 1000 * ratio
  const reach = 8
  const inside = (rx: number, ry: number, rw: number, rh: number, pad = 0): boolean =>
    x >= rx * 1000 - pad &&
    x <= (rx + rw) * 1000 + pad &&
    y >= ry * H - pad &&
    y <= (ry + rh) * H + pad
  switch (a.kind) {
    case 'pen':
    case 'marker':
    case 'line':
    case 'arrow': {
      const pts = a.path.map(([px, py]) => [(px ?? 0) * 1000, (py ?? 0) * H] as const)
      const pad = reach + widthOf(a) / 2
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1]
        const q = pts[i]
        if (p && q && segmentDistance(x, y, p[0], p[1], q[0], q[1]) <= pad) return true
      }
      return false
    }
    case 'highlight':
    case 'underline':
    case 'strike':
      return a.path.some((r) => inside(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0, r[3] ?? 0, 2))
    case 'rect':
    case 'ellipse':
      return inside(a.rect.x ?? 0, a.rect.y ?? 0, a.rect.w ?? 0, a.rect.h ?? 0, reach)
    case 'text': {
      const size = widthOf(a)
      const lines = (a.bodyMd ?? '').split('\n')
      const w = Math.max(...lines.map((l) => l.length)) * size * 0.56
      const tx = (a.rect.x ?? 0) * 1000
      const ty = (a.rect.y ?? 0) * H
      return (
        x >= tx - 4 && x <= tx + w + 4 && y >= ty - 4 && y <= ty + lines.length * size * 1.25 + 4
      )
    }
    case 'comment':
    case 'flag':
      return Math.hypot(x - (a.rect.x ?? 0) * 1000, y - (a.rect.y ?? 0) * H) <= 16
    default:
      return false
  }
}

/** The SVG for one saved annotation (comments and flags are drawn as buttons elsewhere). */
export function renderInk(a: Annotation, ratio: number): ReactNode {
  const H = 1000 * ratio
  const c = a.color ?? '#facc15'
  const w = widthOf(a)
  const P = (pts: number[][]): string =>
    pts.map(([x, y]) => `${(x ?? 0) * 1000},${(y ?? 0) * H}`).join(' ')
  switch (a.kind) {
    case 'highlight':
      return a.path.map((r, i) => (
        <rect
          key={`${a.id}-${i}`}
          x={(r[0] ?? 0) * 1000}
          y={(r[1] ?? 0) * H}
          width={(r[2] ?? 0) * 1000}
          height={(r[3] ?? 0) * H}
          fill={c}
          opacity={0.35}
          style={{ mixBlendMode: 'multiply' }}
        />
      ))
    case 'underline':
    case 'strike':
      return a.path.map((r, i) => {
        const y = ((r[1] ?? 0) + (r[3] ?? 0) * (a.kind === 'strike' ? 0.5 : 1)) * H
        return (
          <line
            key={`${a.id}-${i}`}
            x1={(r[0] ?? 0) * 1000}
            x2={((r[0] ?? 0) + (r[2] ?? 0)) * 1000}
            y1={y}
            y2={y}
            stroke={c}
            strokeWidth={2.5}
          />
        )
      })
    case 'pen':
    case 'marker':
      return (
        <polyline
          key={a.id}
          points={P(a.path)}
          fill="none"
          stroke={c}
          strokeWidth={w}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={a.kind === 'marker' ? 0.35 : 1}
        />
      )
    case 'line':
    case 'arrow': {
      const [p, q] = a.path
      if (!p || !q) return null
      const x1 = (p[0] ?? 0) * 1000
      const y1 = (p[1] ?? 0) * H
      const x2 = (q[0] ?? 0) * 1000
      const y2 = (q[1] ?? 0) * H
      return (
        <g key={a.id} stroke={c} strokeWidth={w} strokeLinecap="round" fill="none">
          <line x1={x1} y1={y1} x2={x2} y2={y2} />
          {a.kind === 'arrow' ? (
            <polyline
              points={(() => {
                const [l, r] = arrowHead(x1, y1, x2, y2, w)
                return `${l?.[0]},${l?.[1]} ${x2},${y2} ${r?.[0]},${r?.[1]}`
              })()}
              strokeLinejoin="round"
            />
          ) : null}
        </g>
      )
    }
    case 'rect':
    case 'ellipse': {
      const x = (a.rect.x ?? 0) * 1000
      const y = (a.rect.y ?? 0) * H
      const rw = (a.rect.w ?? 0) * 1000
      const rh = (a.rect.h ?? 0) * H
      return a.kind === 'rect' ? (
        <rect
          key={a.id}
          x={x}
          y={y}
          width={rw}
          height={rh}
          fill="none"
          stroke={c}
          strokeWidth={w}
          rx={2}
        />
      ) : (
        <ellipse
          key={a.id}
          cx={x + rw / 2}
          cy={y + rh / 2}
          rx={rw / 2}
          ry={rh / 2}
          fill="none"
          stroke={c}
          strokeWidth={w}
        />
      )
    }
    case 'text':
      return (
        <text
          key={a.id}
          x={(a.rect.x ?? 0) * 1000}
          y={(a.rect.y ?? 0) * H}
          fill={c}
          fontSize={w}
          fontFamily="Helvetica, Arial, sans-serif"
          dominantBaseline="hanging"
        >
          {(a.bodyMd ?? '').split('\n').map((line, i) => (
            <tspan key={i} x={(a.rect.x ?? 0) * 1000} dy={i === 0 ? 0 : w * 1.25}>
              {line || ' '}
            </tspan>
          ))}
        </text>
      )
    default:
      return null
  }
}
