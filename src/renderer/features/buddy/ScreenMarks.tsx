import { motion } from 'framer-motion'
import { memo } from 'react'
import { rectToScreen, toScreen, type Rect } from '@shared/buddy'
import type { LessonItem } from '@shared/lesson'

type Mark = Extract<LessonItem, { t: 'mark' }>

/** Bright inks that read on any page, light or dark; each stroke gets a white halo too. */
const INK: Record<string, string> = {
  ink: '#1f2937',
  blue: '#2563eb',
  yellow: '#eab308',
  green: '#16a34a',
  red: '#e0312b',
  purple: '#7c3aed',
  orange: '#ea580c',
  pink: '#db2777',
  teal: '#0d9488',
  grey: '#6b7280',
}

/** A small, repeatable wobble so the same mark always draws the same way. */
function wobble(seed: string): (i: number) => number {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (i) => {
    const x = Math.sin((h % 997) + i * 12.9898) * 43758.5453
    return x - Math.floor(x) - 0.5
  }
}

const f = (n: number): string => n.toFixed(1)

/** A hand-drawn loop round the rectangle that overshoots where it started, like a pen. */
function loop(r: Rect, seed: string): string {
  const n = wobble(seed)
  const cx = r.x + r.w / 2
  const cy = r.y + r.h / 2
  const rx = r.w / 2 + Math.max(8, r.w * 0.08)
  const ry = r.h / 2 + Math.max(7, r.h * 0.12)
  const steps = 28
  const start = -Math.PI * 0.62
  const sweep = Math.PI * 2.16
  const pts: string[] = []
  for (let i = 0; i <= steps; i++) {
    const a = start + (sweep * i) / steps
    const k = 1 + n(i) * 0.06 + (i / steps) * 0.05
    pts.push(`${f(cx + Math.cos(a) * rx * k)} ${f(cy + Math.sin(a) * ry * k)}`)
  }
  return `M ${pts[0]} ${pts
    .slice(1)
    .map((p) => `L ${p}`)
    .join(' ')}`
}

function box(r: Rect, seed: string): string {
  const n = wobble(seed)
  const p = 6
  const x0 = r.x - p
  const y0 = r.y - p
  const x1 = r.x + r.w + p
  const y1 = r.y + r.h + p
  return `M ${f(x0 + n(1) * 3)} ${f(y0 + n(2) * 3)} L ${f(x1 + n(3) * 3)} ${f(y0 + n(4) * 2)} L ${f(
    x1 + n(5) * 2,
  )} ${f(y1 + n(6) * 3)} L ${f(x0 + n(7) * 3)} ${f(y1 + n(8) * 2)} Z`
}

function underline(r: Rect, seed: string): string {
  const n = wobble(seed)
  const y = r.y + r.h + 4
  const steps = Math.max(4, Math.round(r.w / 40))
  let d = `M ${f(r.x - 2)} ${f(y)}`
  for (let i = 1; i <= steps; i++) {
    const x = r.x - 2 + ((r.w + 4) * i) / steps
    d += ` Q ${f(x - r.w / steps / 2)} ${f(y + 3 + n(i) * 3)} ${f(x)} ${f(y + n(i + 9) * 2)}`
  }
  return d
}

function arrow(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  // A gentle curve, then the head.
  const mx = (from.x + to.x) / 2 - uy * len * 0.12
  const my = (from.y + to.y) / 2 + ux * len * 0.12
  const head = Math.min(18, len * 0.35)
  const hx1 = to.x - ux * head - uy * head * 0.6
  const hy1 = to.y - uy * head + ux * head * 0.6
  const hx2 = to.x - ux * head + uy * head * 0.6
  const hy2 = to.y - uy * head - ux * head * 0.6
  return `M ${f(from.x)} ${f(from.y)} Q ${f(mx)} ${f(my)} ${f(to.x)} ${f(to.y)} M ${f(hx1)} ${f(
    hy1,
  )} L ${f(to.x)} ${f(to.y)} L ${f(hx2)} ${f(hy2)}`
}

function tick(r: Rect): string {
  const s = Math.max(18, Math.min(48, Math.min(r.w, r.h) || 28))
  const x = r.x + r.w + 6
  const y = r.y + r.h / 2
  return `M ${f(x)} ${f(y)} L ${f(x + s * 0.35)} ${f(y + s * 0.4)} L ${f(x + s)} ${f(y - s * 0.55)}`
}

function cross(r: Rect): string {
  const s = Math.max(16, Math.min(40, Math.min(r.w, r.h) || 26))
  const x = r.x + r.w + 8
  const y = r.y + r.h / 2 - s / 2
  return `M ${f(x)} ${f(y)} L ${f(x + s)} ${f(y + s)} M ${f(x + s)} ${f(y)} L ${f(x)} ${f(y + s)}`
}

function bracket(r: Rect): string {
  const x = r.x - 10
  return `M ${f(x + 8)} ${f(r.y - 2)} Q ${f(x)} ${f(r.y)} ${f(x)} ${f(r.y + 12)} L ${f(x)} ${f(
    r.y + r.h - 12,
  )} Q ${f(x)} ${f(r.y + r.h)} ${f(x + 8)} ${f(r.y + r.h + 2)}`
}

function pathFor(mark: Mark, area: Rect): string {
  const r = rectToScreen(mark.at, area)
  const seed = mark.id ?? String(mark.at.join(','))
  switch (mark.shape) {
    case 'circle':
      return loop(r, seed)
    case 'box':
      return box(r, seed)
    case 'underline':
      return underline(r, seed)
    case 'arrow':
      return arrow(
        toScreen([mark.at[0], mark.at[1]], area),
        toScreen([mark.at[2], mark.at[3]], area),
      )
    case 'tick':
      return tick(r)
    case 'cross':
      return cross(r)
    case 'bracket':
      return bracket(r)
    default:
      return ''
  }
}

/** Where a mark's handwritten note goes: just above its top right, kept on screen. */
function notePlace(mark: Mark, area: Rect, size: { w: number; h: number }) {
  const r = rectToScreen(mark.at, area)
  const x = Math.min(size.w - 160, r.x + r.w + 10)
  const y = r.y > 40 ? r.y - 10 : r.y + r.h + 30
  return { x: Math.max(8, x), y }
}

/**
 * The marks the tutor has drawn on the student's real screen so far, each drawn in like a pen
 * stroke. Coordinates are percent of the screenshot, mapped onto `area` (where the screenshot
 * sits in this window).
 */
export const ScreenMarks = memo(function ScreenMarks({
  marks,
  area,
  size,
}: {
  marks: Mark[]
  area: Rect
  size: { w: number; h: number }
}) {
  return (
    <svg
      className="pointer-events-none fixed inset-0"
      width={size.w}
      height={size.h}
      viewBox={`0 0 ${size.w} ${size.h}`}
      aria-hidden
    >
      {marks.map((mark, i) => {
        const colour = INK[mark.c] ?? INK.red
        if (mark.shape === 'highlight') {
          const r = rectToScreen(mark.at, area)
          return (
            <motion.rect
              key={`${mark.id}-${i}`}
              x={r.x - 3}
              y={r.y - 2}
              height={r.h + 4}
              rx={3}
              fill={mark.c === 'red' ? INK.yellow : colour}
              style={{ mixBlendMode: 'multiply' }}
              initial={{ width: 0, opacity: 0.4 }}
              animate={{ width: r.w + 6, opacity: 0.38 }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
            />
          )
        }
        const d = pathFor(mark, area)
        if (!d) return null
        const place = mark.note ? notePlace(mark, area, size) : null
        return (
          <g key={`${mark.id}-${i}`}>
            {(['halo', 'ink'] as const).map((layer) => (
              <motion.path
                key={layer}
                d={d}
                fill="none"
                stroke={layer === 'halo' ? 'rgba(255,255,255,0.85)' : colour}
                strokeWidth={layer === 'halo' ? 7.5 : 3.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.55, ease: [0.3, 0.1, 0.3, 1] }}
              />
            ))}
            {place ? (
              <motion.text
                x={place.x}
                y={place.y}
                fill={colour}
                stroke="rgba(255,255,255,0.9)"
                strokeWidth={4}
                paintOrder="stroke"
                style={{ font: '600 24px Caveat, cursive' }}
                // y here is a transform on top of the text's own y, so it is a small offset.
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4, duration: 0.3 }}
              >
                {mark.note}
              </motion.text>
            ) : null}
          </g>
        )
      })}
    </svg>
  )
})
