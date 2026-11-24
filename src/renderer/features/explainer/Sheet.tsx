import type { ReactNode } from 'react'
import type { LessonColor, LessonItem, LessonSheet } from '@shared/lesson'
import { ease, placeSheet, type SheetZoom } from './sheet-layout'

type Mark = Extract<LessonItem, { t: 'mark' }>

/** Pen colours that read on a white page (the board's own colours are made for a dark board). */
const PAPER: Record<LessonColor, string> = {
  red: '#e0312b',
  orange: '#e8590c',
  yellow: '#f5b700',
  green: '#1a9e4b',
  teal: '#0c8599',
  blue: '#1f6feb',
  purple: '#7b3fe4',
  pink: '#d6336c',
  grey: '#6c757d',
  ink: '#1d1d1f',
}

const HAND = '"Kalam", "Caveat", "Comic Sans MS", cursive'
/** A small, repeatable wobble so marks look hand-drawn but never change between frames. */
function wobble(seed: number, i: number): number {
  return Math.sin(seed * 12.9898 + i * 78.233) * 0.5 + Math.sin(seed * 3.1 + i * 1.7) * 0.5
}

function seedOf(key: string): number {
  let h = 0
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 9973
  return h / 97
}

function path(points: [number, number][]): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
}

function shapePath(mark: Mark, w: number, h: number, seed: number): string {
  const [ax0, ay0, ax1, ay1] = mark.at
  const x0 = (Math.min(ax0, ax1) / 100) * w
  const x1 = (Math.max(ax0, ax1) / 100) * w
  const y0 = (Math.min(ay0, ay1) / 100) * h
  const y1 = (Math.max(ay0, ay1) / 100) * h
  const pad = Math.max(6, Math.min(w, h) * 0.012)
  switch (mark.shape) {
    case 'circle': {
      const cx = (x0 + x1) / 2
      const cy = (y0 + y1) / 2
      const rx = (x1 - x0) / 2 + pad * 1.6
      const ry = (y1 - y0) / 2 + pad * 1.4
      const pts: [number, number][] = []
      // A little over a full turn, starting top left, like a pen circling words.
      for (let i = 0; i <= 64; i++) {
        const a = -2.1 + (i / 64) * (Math.PI * 2 + 0.45)
        const r = 1 + wobble(seed, i) * 0.035 + (i / 64) * 0.05
        pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r])
      }
      return path(pts)
    }
    case 'box': {
      const j = (i: number): number => wobble(seed, i) * pad * 0.4
      return path([
        [x0 - pad + j(1), y0 - pad + j(2)],
        [x1 + pad + j(3), y0 - pad + j(4)],
        [x1 + pad + j(5), y1 + pad + j(6)],
        [x0 - pad + j(7), y1 + pad + j(8)],
        [x0 - pad + j(9), y0 - pad + j(10)],
      ])
    }
    case 'underline': {
      const pts: [number, number][] = []
      for (let i = 0; i <= 24; i++) {
        const x = x0 + ((x1 - x0) * i) / 24
        pts.push([x, y1 + pad * 0.8 + Math.sin(i * 0.9 + seed) * pad * 0.25])
      }
      return path(pts)
    }
    case 'arrow': {
      const sx = (ax0 / 100) * w
      const sy = (ay0 / 100) * h
      const ex = (ax1 / 100) * w
      const ey = (ay1 / 100) * h
      const mx = (sx + ex) / 2 - (ey - sy) * 0.12
      const my = (sy + ey) / 2 + (ex - sx) * 0.12
      const pts: [number, number][] = []
      for (let i = 0; i <= 24; i++) {
        const t = i / 24
        pts.push([
          (1 - t) ** 2 * sx + 2 * (1 - t) * t * mx + t * t * ex,
          (1 - t) ** 2 * sy + 2 * (1 - t) * t * my + t * t * ey,
        ])
      }
      const ang = Math.atan2(ey - my, ex - mx)
      const len = Math.max(14, Math.min(w, h) * 0.03)
      return `${path(pts)} M${(ex - len * Math.cos(ang - 0.45)).toFixed(1)} ${(ey - len * Math.sin(ang - 0.45)).toFixed(1)} L${ex.toFixed(1)} ${ey.toFixed(1)} L${(ex - len * Math.cos(ang + 0.45)).toFixed(1)} ${(ey - len * Math.sin(ang + 0.45)).toFixed(1)}`
    }
    case 'tick':
      return path([
        [x0, y0 + (y1 - y0) * 0.55],
        [x0 + (x1 - x0) * 0.35, y1],
        [x1, y0],
      ])
    case 'cross':
      return `${path([
        [x0, y0],
        [x1, y1],
      ])} ${path([
        [x1, y0],
        [x0, y1],
      ])}`
    case 'bracket': {
      const x = x1 + pad * 1.5
      const d = pad * 1.4
      const mid = (y0 + y1) / 2
      return `M${x} ${y0} Q${x + d} ${y0} ${x + d} ${y0 + d} L${x + d} ${mid - d} Q${x + d} ${mid} ${x + d * 2} ${mid} Q${x + d} ${mid} ${x + d} ${mid + d} L${x + d} ${y1 - d} Q${x + d} ${y1} ${x} ${y1}`
    }
    default:
      return ''
  }
}

/**
 * The student's question page on the board, marked up by hand as the tutor talks: circles,
 * underlines and highlights appear stroke by stroke, with short notes beside them, and the page
 * glides in on the part being discussed.
 */
export function SheetView({
  sheet,
  frame,
  marks,
  zoom,
  label,
}: {
  label?: string | null
  sheet: LessonSheet
  frame: { x: number; y: number; w: number; h: number }
  marks: { item: Mark; p: number; focus: boolean; key: string }[]
  zoom: SheetZoom | null
}) {
  const place = placeSheet(sheet, frame, zoom)
  const { w, h, k } = place
  const stroke = 5 / k
  const notes: ReactNode[] = []
  const shapes = marks.map(({ item, p, focus, key }) => {
    const colour = PAPER[item.c]
    const seed = seedOf(key)
    const glow = focus ? `drop-shadow(0 0 ${8 / k}px ${colour})` : undefined
    if (item.note && p > 0.6) {
      const [ax0, ay0, ax1, ay1] = item.at
      const right = Math.max(ax0, ax1) < 68
      const nx = ((right ? Math.max(ax0, ax1) : Math.min(ax0, ax1)) / 100) * w
      const ny = ((ay0 + ay1) / 2 / 100) * h
      notes.push(
        <div
          key={`n-${key}`}
          className="absolute whitespace-nowrap"
          style={{
            left: right ? nx + 18 / k : undefined,
            right: right ? undefined : w - nx + 18 / k,
            top: ny,
            transform: 'translateY(-50%)',
            opacity: Math.min(1, (p - 0.6) / 0.3),
            color: colour,
            fontFamily: HAND,
            fontSize: 30 / k,
            lineHeight: 1.1,
            padding: `${3 / k}px ${8 / k}px`,
            borderRadius: 8 / k,
            background: 'rgba(255,255,255,0.88)',
            boxShadow: `0 ${2 / k}px ${8 / k}px rgba(0,0,0,0.12)`,
          }}
        >
          {item.note}
        </div>,
      )
    }
    if (item.shape === 'highlight') {
      const [ax0, ay0, ax1, ay1] = item.at
      const x0 = (Math.min(ax0, ax1) / 100) * w
      const y0 = (Math.min(ay0, ay1) / 100) * h
      const ww = (Math.abs(ax1 - ax0) / 100) * w
      const hh = (Math.abs(ay1 - ay0) / 100) * h
      return (
        <rect
          key={key}
          x={x0 - 3}
          y={y0 - 2}
          width={Math.max(0, (ww + 6) * ease(Math.min(1, p)))}
          height={hh + 4}
          rx={4}
          fill={item.c === 'red' ? PAPER.yellow : colour}
          opacity={0.38}
          style={{ mixBlendMode: 'multiply', filter: glow }}
        />
      )
    }
    return (
      <path
        key={key}
        d={shapePath(item, w, h, seed)}
        pathLength={1}
        strokeDasharray="1"
        strokeDashoffset={1 - Math.min(1, p)}
        fill="none"
        stroke={colour}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ filter: glow }}
      />
    )
  })

  return (
    <div
      className="absolute overflow-hidden rounded-lg"
      style={{ left: frame.x, top: frame.y, width: frame.w, height: frame.h }}
    >
      <div
        className="absolute top-0 left-0"
        style={{
          width: w,
          height: h,
          transformOrigin: '0 0',
          transform: `translate(${place.tx}px, ${place.ty}px) scale(${k})`,
        }}
      >
        <img
          src={sheet.src}
          alt="Your question"
          draggable={false}
          className="absolute inset-0 h-full w-full select-none"
          style={{ background: '#fff', boxShadow: '0 6px 30px rgba(0,0,0,0.35)' }}
        />
        <svg className="absolute inset-0 overflow-visible" width={w} height={h}>
          {shapes}
        </svg>
        {notes}
      </div>
      {label ? (
        <span
          className="absolute top-3 left-3 rounded-full px-3 py-1"
          style={{ background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: 22 }}
        >
          {label}
        </span>
      ) : null}
    </div>
  )
}
