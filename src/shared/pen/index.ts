/**
 * The screen helper's pen. Everything it draws (marks on the student's screen, the working and
 * diagrams on its paper, handwritten notes) is turned into pen strokes, so the pointer can be
 * seen tracing each one: letters are written stroke by stroke in a single-line font, boxes are
 * drawn round, highlights are swiped. Pure geometry, no DOM, so it can be tested.
 */
import type { Graph, LessonItem, LessonScene } from '../lesson'
import { compileFormula } from '../whiteboard'
import { HERSHEY } from './hershey'

export interface Pt {
  x: number
  y: number
}
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface Stroke {
  pts: Pt[]
  color: string
  width: number
  /** A white edge under the ink so it reads on any page. */
  halo?: boolean
  alpha?: number
  /** Square ends, for the highlighter. */
  flat?: boolean
}

export interface Fill {
  pts: Pt[]
  color: string
  alpha: number
  /** Shown as the op starts (a sticky note's paper) rather than once the outline is drawn. */
  first?: boolean
  shadow?: boolean
}

/** Maths can't be traced letter by letter, so it is typeset and revealed under a moving pen. */
export interface MathPiece {
  tex: string
  box: Box
  color: string
  size: number
}

export interface Op {
  id: string
  /** Screen ops draw over the student's page; paper ops sit on the helper's sheet. */
  layer: 'screen' | 'paper'
  strokes: Stroke[]
  fills: Fill[]
  math?: MathPiece
  /** Pixels per millisecond while the pen is down. */
  speed: number
}

/** Bright inks that read on any page; screen strokes get a white halo too. */
export const INKS: Record<string, string> = {
  ink: '#1f2328',
  blue: '#2563eb',
  yellow: '#e0a800',
  green: '#16a34a',
  red: '#e0312b',
  purple: '#7c3aed',
  orange: '#ea580c',
  pink: '#db2777',
  teal: '#0d9488',
  grey: '#6b7280',
}
const inkOf = (c: string | undefined): string => INKS[c ?? 'ink'] ?? INKS.ink ?? '#1f2328'

/* ---------------------------------------------------------------- handwriting */

type Glyph = { paths: Pt[][]; advance: number }
const glyphCache = new Map<number, Glyph>()

function glyph(code: number): Glyph {
  const hit = glyphCache.get(code)
  if (hit) return hit
  const entry = HERSHEY[code - 33] ?? HERSHEY['?'.charCodeAt(0) - 33]
  const paths: Pt[][] = []
  if (entry) {
    let current: Pt[] | null = null
    for (const token of entry[0].split(' ')) {
      if (!token) continue
      const start = token.startsWith('M')
      const [xs, ys] = token.replace(/^[ML]/, '').split(',')
      const p = { x: Number(xs), y: Number(ys) }
      if (start || !current) {
        current = [p]
        paths.push(current)
      } else current.push(p)
    }
  }
  const g = { paths, advance: (entry?.[1] ?? 8) * 2 }
  glyphCache.set(code, g)
  return g
}

/** Glyph units from the top of a capital to the baseline. */
const CAP = 21
const SPACE = 16

/** How wide a line of handwriting is at this size (the height of a capital, in pixels). */
export function textWidth(text: string, size: number): number {
  const k = size / CAP
  let w = 0
  for (const ch of text) {
    const code = ch.charCodeAt(0)
    w += code === 32 || code > 126 || code < 33 ? SPACE * k : glyph(code).advance * k
  }
  return w
}

/** Breaks words onto lines no wider than `max`. */
export function wrapText(text: string, max: number, size: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (line && textWidth(next, size) > max) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

/** Swaps characters the font lacks for ones it has (Hershey Simplex is plain ASCII). */
function plain(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/×/g, 'x')
    .replace(/÷/g, '/')
    .replace(/→/g, '->')
    .replace(/…/g, '...')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/°/g, ' deg')
    .replace(/√/g, 'sqrt')
    .replace(/π/g, 'pi')
    .replace(/[^\x20-\x7e]/g, '')
}

/**
 * One line of handwriting as pen strokes, its top-left corner at `at`. A tiny steady wobble
 * keeps it from looking typeset.
 */
export function textStrokes(
  text: string,
  at: Pt,
  size: number,
  color: string,
  options: { halo?: boolean; width?: number } = {},
): Stroke[] {
  const k = size / CAP
  const out: Stroke[] = []
  let x = at.x
  let i = 0
  for (const ch of plain(text)) {
    const code = ch.charCodeAt(0)
    if (code === 32) {
      x += SPACE * k
      continue
    }
    const g = glyph(code)
    const wob = Math.sin(i++ * 2.3) * 0.35
    for (const path of g.paths)
      out.push({
        pts: path.map((p) => ({ x: x + p.x * k + wob, y: at.y + (p.y - 1) * k + wob * 0.6 })),
        color,
        width: options.width ?? Math.max(1.6, size / 11),
        halo: options.halo,
      })
    x += g.advance * k
  }
  return out
}

/* ---------------------------------------------------------------- shapes */

function wobble(seed: string): (i: number) => number {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (i) => {
    const v = Math.sin((Math.abs(h) % 997) + i * 12.9898) * 43758.5453
    return v - Math.floor(v) - 0.5
  }
}

function quad(a: Pt, c: Pt, b: Pt, steps = 16): Pt[] {
  const pts: Pt[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    pts.push({
      x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    })
  }
  return pts
}

/** A hand-drawn loop round a rectangle that overshoots where it started, like a pen. */
export function loopPts(r: Box, seed: string, pad = true): Pt[] {
  const n = wobble(seed)
  const cx = r.x + r.w / 2
  const cy = r.y + r.h / 2
  const rx = r.w / 2 + (pad ? Math.max(8, r.w * 0.08) : 0)
  const ry = r.h / 2 + (pad ? Math.max(7, r.h * 0.12) : 0)
  const steps = 40
  const start = -Math.PI * 0.62
  const sweep = Math.PI * (pad ? 2.14 : 2)
  const pts: Pt[] = []
  for (let i = 0; i <= steps; i++) {
    const a = start + (sweep * i) / steps
    const k = pad ? 1 + n(i) * 0.05 + (i / steps) * 0.05 : 1
    pts.push({ x: cx + Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k })
  }
  return pts
}

function rectPts(r: Box, radius: number): Pt[] {
  const q = Math.min(radius, r.w / 2, r.h / 2)
  const corner = (cx: number, cy: number, a0: number): Pt[] =>
    Array.from({ length: 5 }, (_, i) => {
      const a = a0 + (Math.PI / 2) * (i / 4)
      return { x: cx + Math.cos(a) * q, y: cy + Math.sin(a) * q }
    })
  return [
    ...corner(r.x + q, r.y + q, Math.PI),
    ...corner(r.x + r.w - q, r.y + q, -Math.PI / 2),
    ...corner(r.x + r.w - q, r.y + r.h - q, 0),
    ...corner(r.x + q, r.y + r.h - q, Math.PI / 2),
    { x: r.x, y: r.y + q },
  ]
}

/** An arrow from one point to another with a gentle bend, as shaft and head. */
export function arrowStrokes(
  from: Pt,
  to: Pt,
  color: string,
  width: number,
  bend = 0.12,
  halo = false,
): Stroke[] {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const c = { x: (from.x + to.x) / 2 - uy * len * bend, y: (from.y + to.y) / 2 + ux * len * bend }
  // The head points along the curve's last stretch.
  const tx = to.x - c.x
  const ty = to.y - c.y
  const tl = Math.hypot(tx, ty) || 1
  const hx = tx / tl
  const hy = ty / tl
  const head = Math.min(16, len * 0.3)
  return [
    { pts: quad(from, c, to), color, width, halo },
    {
      pts: [
        { x: to.x - hx * head - hy * head * 0.6, y: to.y - hy * head + hx * head * 0.6 },
        to,
        { x: to.x - hx * head + hy * head * 0.6, y: to.y - hy * head - hx * head * 0.6 },
      ],
      color,
      width,
      halo,
    },
  ]
}

/* ---------------------------------------------------------------- marks on the screen */

type Mark = Extract<LessonItem, { t: 'mark' }>

const pctToScreen = (p: readonly [number, number], area: Box): Pt => ({
  x: area.x + (clamp(p[0]) / 100) * area.w,
  y: area.y + (clamp(p[1]) / 100) * area.h,
})
const clamp = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0)
function pctRect(at: readonly [number, number, number, number], area: Box): Box {
  const a = pctToScreen([at[0], at[1]], area)
  const b = pctToScreen([at[2], at[3]], area)
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  }
}

/** A mark on the student's screen (percent of the screenshot, placed on `area`) as pen work. */
export function markOp(
  mark: Mark,
  area: Box,
  screen: { width: number; height: number },
  key: string,
): Op {
  const color = inkOf(mark.c === 'ink' ? 'red' : mark.c)
  const r = pctRect(mark.at, area)
  const seed = mark.id ?? key
  const w = 3.6
  const strokes: Stroke[] = []
  const fills: Fill[] = []
  let speed = 1.3
  switch (mark.shape) {
    case 'circle':
      strokes.push({ pts: loopPts(r, seed), color, width: w, halo: true })
      break
    case 'box':
      strokes.push({
        pts: rectPts({ x: r.x - 6, y: r.y - 6, w: r.w + 12, h: r.h + 12 }, 6),
        color,
        width: w,
        halo: true,
      })
      break
    case 'underline': {
      const n = wobble(seed)
      const y = r.y + r.h + 4
      const steps = Math.max(3, Math.round(r.w / 46))
      const pts: Pt[] = [{ x: r.x - 2, y }]
      for (let i = 1; i <= steps; i++) {
        const x = r.x - 2 + ((r.w + 4) * i) / steps
        pts.push(
          ...quad(
            pts[pts.length - 1] ?? { x, y },
            { x: x - r.w / steps / 2, y: y + 3 + n(i) * 3 },
            { x, y: y + n(i + 9) * 2 },
            6,
          ).slice(1),
        )
      }
      strokes.push({ pts, color, width: w, halo: true })
      break
    }
    case 'highlight':
      strokes.push({
        pts: [
          { x: r.x - 3, y: r.y + r.h / 2 },
          { x: r.x + r.w + 3, y: r.y + r.h / 2 },
        ],
        color: mark.c === 'red' || mark.c === 'ink' ? '#facc15' : color,
        width: Math.max(10, r.h + 6),
        alpha: 0.38,
        flat: true,
      })
      speed = 0.9
      break
    case 'arrow':
      strokes.push(
        ...arrowStrokes(
          pctToScreen([mark.at[0], mark.at[1]], area),
          pctToScreen([mark.at[2], mark.at[3]], area),
          color,
          w,
          0.12,
          true,
        ),
      )
      break
    case 'tick': {
      const s = Math.max(18, Math.min(46, Math.min(r.w, r.h) || 28))
      const x = r.x + r.w + 6
      const y = r.y + r.h / 2
      strokes.push({
        pts: [
          { x, y },
          { x: x + s * 0.35, y: y + s * 0.4 },
          { x: x + s, y: y - s * 0.55 },
        ],
        color,
        width: w + 0.6,
        halo: true,
      })
      break
    }
    case 'cross': {
      const s = Math.max(16, Math.min(40, Math.min(r.w, r.h) || 26))
      const x = r.x + r.w + 8
      const y = r.y + r.h / 2 - s / 2
      strokes.push(
        {
          pts: [
            { x, y },
            { x: x + s, y: y + s },
          ],
          color,
          width: w + 0.6,
          halo: true,
        },
        {
          pts: [
            { x: x + s, y },
            { x, y: y + s },
          ],
          color,
          width: w + 0.6,
          halo: true,
        },
      )
      break
    }
    case 'bracket': {
      const x = r.x - 10
      strokes.push({
        pts: [
          ...quad({ x: x + 8, y: r.y - 2 }, { x, y: r.y }, { x, y: r.y + 12 }, 6),
          ...quad({ x, y: r.y + r.h - 12 }, { x, y: r.y + r.h }, { x: x + 8, y: r.y + r.h + 2 }, 6),
        ],
        color,
        width: w,
        halo: true,
      })
      break
    }
    case 'sticky': {
      // A sticky note stuck onto the page, written on by hand.
      const box = { x: r.x, y: r.y, w: Math.max(150, r.w), h: Math.max(90, r.h) }
      fills.push({ pts: rectPts(box, 4), color: '#fde68a', alpha: 1, first: true, shadow: true })
      const size = Math.min(22, Math.max(15, box.h / 5))
      const lines = wrapText(mark.note, box.w - 24, size).slice(0, 5)
      lines.forEach((line, i) =>
        strokes.push(
          ...textStrokes(line, { x: box.x + 12, y: box.y + 14 + i * size * 1.55 }, size, '#3f3a2a'),
        ),
      )
      return { id: key, layer: 'screen', strokes, fills, speed: 0.95 }
    }
  }
  if (mark.note) {
    const size = 20
    const x = Math.max(8, Math.min(screen.width - textWidth(mark.note, size) - 12, r.x + r.w + 12))
    const y = r.y > 44 ? r.y - size - 10 : r.y + r.h + 12
    strokes.push(...textStrokes(mark.note, { x, y }, size, color, { halo: true, width: 2.4 }))
  }
  return { id: key, layer: 'screen', strokes, fills, speed }
}

/* ---------------------------------------------------------------- the paper sheet */

const WORKING = new Set(['text', 'math'])
const DIAGRAM = new Set([
  'line',
  'arrow',
  'poly',
  'circle',
  'sector',
  'rightangle',
  'label',
  'box',
  'point',
  'curve',
])

/** Whether a scene puts anything on the helper's paper. */
export function usesPaper(scene: LessonScene): boolean {
  return !!scene.graph || scene.items.some((i) => WORKING.has(i.t) || DIAGRAM.has(i.t))
}

interface PaperState {
  y: number
  graph: Graph | null
}

/**
 * Lays out every scene's working and diagram on the paper, scene by scene: working goes down a
 * column on the left (on the whole sheet when there is no diagram), the diagram fills the right.
 * Returns each scene's ops and which scenes wipe the paper first.
 */
export function paperOps(
  scenes: LessonScene[],
  paper: Box,
): { ops: Op[][]; wipes: boolean[]; wipesText: boolean[] } {
  const pad = Math.max(18, paper.w * 0.045)
  const titleSize = Math.min(30, Math.max(20, paper.w / 26))
  const size = Math.min(24, Math.max(15, paper.w / 34))
  const anyDiagram = scenes.some((s) => s.graph || s.items.some((i) => DIAGRAM.has(i.t)))
  const anyWorking = scenes.some((s) => s.items.some((i) => WORKING.has(i.t)))
  const split = anyDiagram && anyWorking
  const colW = split ? paper.w * 0.42 - pad * 1.5 : paper.w - pad * 2
  const top = paper.y + pad + titleSize * 1.9
  const region: Box = split
    ? {
        x: paper.x + paper.w * 0.42,
        y: top,
        w: paper.w * 0.58 - pad,
        h: paper.y + paper.h - pad - top,
      }
    : { x: paper.x + pad, y: top, w: paper.w - pad * 2, h: paper.y + paper.h - pad - top }

  const state: PaperState = { y: top, graph: null }
  const ops: Op[][] = []
  const wipes: boolean[] = []
  const wipesText: boolean[] = []
  scenes.forEach((scene, si) => {
    const list: Op[] = []
    const wipe = si > 0 && scene.clear
    wipes.push(wipe)
    wipesText.push(si > 0 && scene.clearText && !scene.clear)
    if (wipe || (si > 0 && scene.clearText)) state.y = top
    if (wipe) state.graph = null
    if (scene.graph) state.graph = scene.graph
    // A title written along the top whenever the paper is fresh.
    if ((si === 0 || wipe) && scene.title && usesPaper(scene))
      list.push({
        id: `${si}-title`,
        layer: 'paper',
        strokes: [
          ...textStrokes(
            scene.title.slice(0, 48),
            { x: paper.x + pad, y: paper.y + pad },
            titleSize,
            INKS.ink ?? '#1f2328',
            { width: 2.6 },
          ),
          {
            pts: quad(
              { x: paper.x + pad, y: paper.y + pad + titleSize * 1.3 },
              {
                x:
                  paper.x +
                  pad +
                  Math.min(colW, textWidth(scene.title.slice(0, 48), titleSize)) / 2,
                y: paper.y + pad + titleSize * 1.42,
              },
              {
                x:
                  paper.x +
                  pad +
                  Math.min(paper.w - pad * 2, textWidth(scene.title.slice(0, 48), titleSize)),
                y: paper.y + pad + titleSize * 1.28,
              },
              10,
            ),
            color: INKS.yellow ?? '#e0a800',
            width: 3,
          },
        ],
        fills: [],
        speed: 1.1,
      })
    if (scene.graph) list.push(axesOp(`${si}-axes`, scene.graph, region))
    scene.items.forEach((item, k) => {
      const key = `${si}-${k}`
      if (item.t === 'text') {
        for (const [li, line] of wrapText(item.text, colW, size).entries()) {
          if (state.y + size > paper.y + paper.h - pad) break
          list.push({
            id: `${key}-${li}`,
            layer: 'paper',
            strokes: textStrokes(line, { x: paper.x + pad, y: state.y }, size, inkOf(item.c)),
            fills: [],
            speed: 0.95,
          })
          state.y += size * 1.65
        }
        state.y += size * 0.35
      } else if (item.t === 'math') {
        // Typeset maths reads smaller than handwriting at the same size, so it is set larger.
        const h = size * 2.5
        if (state.y + h > paper.y + paper.h - pad) return
        list.push({
          id: key,
          layer: 'paper',
          strokes: [],
          fills: [],
          math: {
            tex: item.tex,
            box: { x: paper.x + pad, y: state.y, w: colW, h },
            color: inkOf(item.c),
            size: size * 1.4,
          },
          speed: 0.55,
        })
        state.y += h + size * 0.4
      } else if (DIAGRAM.has(item.t)) {
        const op = diagramOp(item, key, region, state.graph, size)
        if (op) list.push(op)
      }
    })
    ops.push(list)
  })
  return { ops, wipes, wipesText }
}

/** Diagram coordinates (graph units, or 0–100 with y up) as a point on the paper. */
function mapper(
  region: Box,
  graph: Graph | null,
): { at: (p: readonly [number, number]) => Pt; unit: number } {
  if (graph) {
    const [x0, x1] = graph.x
    const [y0, y1] = graph.y
    let sx = region.w / (x1 - x0 || 1)
    let sy = region.h / (y1 - y0 || 1)
    let ox = region.x
    let oy = region.y
    if (graph.equal) {
      const s = Math.min(sx, sy)
      ox += (region.w - s * (x1 - x0)) / 2
      oy += (region.h - s * (y1 - y0)) / 2
      sx = s
      sy = s
    }
    return { at: (p) => ({ x: ox + (p[0] - x0) * sx, y: oy + (y1 - p[1]) * sy }), unit: sx }
  }
  const s = Math.min(region.w, region.h) / 100
  const ox = region.x + (region.w - s * 100) / 2
  const oy = region.y + (region.h - s * 100) / 2
  return { at: (p) => ({ x: ox + p[0] * s, y: oy + (100 - p[1]) * s }), unit: s }
}

function axesOp(id: string, graph: Graph, region: Box): Op {
  const m = mapper(region, graph)
  const xAxisY = Math.max(graph.y[0], Math.min(graph.y[1], 0))
  const yAxisX = Math.max(graph.x[0], Math.min(graph.x[1], 0))
  const ink = '#4b5563'
  const strokes: Stroke[] = [
    ...arrowStrokes(m.at([graph.x[0], xAxisY]), m.at([graph.x[1], xAxisY]), ink, 2, 0),
    ...arrowStrokes(m.at([yAxisX, graph.y[0]]), m.at([yAxisX, graph.y[1]]), ink, 2, 0),
  ]
  const xEnd = m.at([graph.x[1], xAxisY])
  const yEnd = m.at([yAxisX, graph.y[1]])
  strokes.push(...textStrokes(graph.xlabel || 'x', { x: xEnd.x - 14, y: xEnd.y + 10 }, 15, ink))
  strokes.push(...textStrokes(graph.ylabel || 'y', { x: yEnd.x + 10, y: yEnd.y - 4 }, 15, ink))
  return { id, layer: 'paper', strokes, fills: [], speed: 1.6 }
}

function diagramOp(
  item: LessonItem,
  id: string,
  region: Box,
  graph: Graph | null,
  size: number,
): Op | null {
  const m = mapper(region, graph)
  const strokes: Stroke[] = []
  const fills: Fill[] = []
  const label = (text: string, at: Pt, color: string, centre = true): void => {
    if (!text) return
    const s = size * 0.85
    const w = textWidth(text, s)
    strokes.push(
      ...textStrokes(text, { x: centre ? at.x - w / 2 : at.x, y: at.y - s / 2 }, s, color),
    )
  }
  switch (item.t) {
    case 'line': {
      const a = m.at(item.from)
      const b = m.at(item.to)
      strokes.push({ pts: [a, b], color: inkOf(item.c), width: 2.4 })
      label(item.label, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - size }, inkOf(item.c))
      break
    }
    case 'arrow': {
      const a = m.at(item.from)
      const b = m.at(item.to)
      strokes.push(...arrowStrokes(a, b, inkOf(item.c), 2.6, item.curve ? item.curve / 100 : 0.06))
      label(item.label, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - size * 0.9 }, inkOf(item.c))
      break
    }
    case 'poly': {
      const pts = item.points.map((p) => m.at(p))
      if (item.close && pts[0]) pts.push(pts[0])
      if (item.fill !== 'none') fills.push({ pts, color: inkOf(item.fill), alpha: 0.18 })
      strokes.push({ pts, color: inkOf(item.c), width: 2.4 })
      break
    }
    case 'circle': {
      const c = m.at(item.at)
      const r = Math.max(4, item.r * m.unit)
      const pts = loopPts({ x: c.x - r, y: c.y - r, w: r * 2, h: r * 2 }, id, false)
      if (item.fill !== 'none') fills.push({ pts, color: inkOf(item.fill), alpha: 0.2 })
      strokes.push({ pts, color: inkOf(item.c), width: 2.4 })
      break
    }
    case 'sector': {
      const c = m.at(item.at)
      const r = Math.max(4, item.r * m.unit)
      const arc: Pt[] = []
      for (let i = 0; i <= 24; i++) {
        const a = ((item.from + ((item.to - item.from) * i) / 24) * Math.PI) / 180
        arc.push({ x: c.x + Math.cos(a) * r, y: c.y - Math.sin(a) * r })
      }
      const pts = [c, ...arc, c]
      if (item.fill !== 'none') fills.push({ pts, color: inkOf(item.fill), alpha: 0.22 })
      strokes.push({ pts, color: inkOf(item.c), width: 2.2 })
      label(item.label, { x: c.x, y: c.y - r - size }, inkOf(item.c))
      break
    }
    case 'rightangle': {
      const c = m.at(item.at)
      const s = 14
      const a = (item.dir * Math.PI) / 180
      const u = { x: Math.cos(a), y: -Math.sin(a) }
      const v = { x: Math.cos(a + Math.PI / 2), y: -Math.sin(a + Math.PI / 2) }
      strokes.push({
        pts: [
          { x: c.x + u.x * s, y: c.y + u.y * s },
          { x: c.x + (u.x + v.x) * s, y: c.y + (u.y + v.y) * s },
          { x: c.x + v.x * s, y: c.y + v.y * s },
        ],
        color: inkOf(item.c),
        width: 2,
      })
      break
    }
    case 'point': {
      const c = m.at(item.at)
      fills.push({
        pts: loopPts({ x: c.x - 5, y: c.y - 5, w: 10, h: 10 }, id, false),
        color: inkOf(item.c),
        alpha: 1,
      })
      strokes.push({
        pts: loopPts({ x: c.x - 5, y: c.y - 5, w: 10, h: 10 }, id, false),
        color: inkOf(item.c),
        width: 2,
      })
      label(item.label, { x: c.x + 10, y: c.y - size * 0.8 }, inkOf(item.c), false)
      break
    }
    case 'label': {
      const c = m.at(item.at)
      if (item.tex)
        return {
          id,
          layer: 'paper',
          strokes: [],
          fills: [],
          math: {
            tex: item.tex,
            box: { x: c.x - 160, y: c.y - size, w: 320, h: size * 2 },
            color: inkOf(item.c),
            size: size * 1.3 * item.size,
          },
          speed: 0.55,
        }
      const s = size * Math.max(0.6, Math.min(2, item.size))
      const w = textWidth(item.text, s)
      strokes.push(...textStrokes(item.text, { x: c.x - w / 2, y: c.y - s / 2 }, s, inkOf(item.c)))
      break
    }
    case 'box': {
      const c = m.at(item.at)
      const w = Math.max(40, item.w * m.unit)
      const h = Math.max(26, item.h * m.unit)
      const r = { x: c.x - w / 2, y: c.y - h / 2, w, h }
      const outline = rectPts(r, 6)
      fills.push({ pts: outline, color: inkOf(item.c), alpha: 0.16 })
      strokes.push({ pts: outline, color: inkOf(item.c), width: 2.2 })
      const s = Math.min(size * 0.9, h / 2.4)
      const lines = wrapText(item.text, w - 12, s).slice(0, 3)
      lines.forEach((line, i) => {
        const lw = textWidth(line, s)
        strokes.push(
          ...textStrokes(
            line,
            { x: c.x - lw / 2, y: c.y - (lines.length * s * 1.5) / 2 + i * s * 1.5 + s * 0.2 },
            s,
            INKS.ink ?? '#1f2328',
          ),
        )
      })
      break
    }
    case 'curve': {
      const fn = compileFormula(item.fn)
      if (!fn || !graph) return null
      const x0 = item.from ?? graph.x[0]
      const x1 = item.to ?? graph.x[1]
      let run: Pt[] = []
      for (let i = 0; i <= 140; i++) {
        const x = x0 + ((x1 - x0) * i) / 140
        const y = fn(x)
        if (!Number.isFinite(y) || y < graph.y[0] - 0.01 || y > graph.y[1] + 0.01) {
          if (run.length > 1) strokes.push({ pts: run, color: inkOf(item.c), width: 2.8 })
          run = []
          continue
        }
        run.push(m.at([x, y]))
      }
      if (run.length > 1) strokes.push({ pts: run, color: inkOf(item.c), width: 2.8 })
      const end = strokes[strokes.length - 1]?.pts.at(-1)
      if (end) label(item.label, { x: end.x + 6, y: end.y - size }, inkOf(item.c), false)
      break
    }
    default:
      return null
  }
  return { id, layer: 'paper', strokes, fills, speed: 1.25 }
}

/* ---------------------------------------------------------------- timing */

export function pathLength(pts: Pt[]): number {
  let len = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    if (a && b) len += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return len
}

const LIFT_MS = 45

/** How long the pen takes over an op, lifts between strokes included. */
export function opMs(op: Op, pace = 1): number {
  if (op.math) return (op.math.box.w * 0.75) / (op.speed * pace) + 120
  let ms = op.fills.some((f) => f.first) ? 220 : 0
  let at: Pt | null = null
  for (const s of op.strokes) {
    const start = s.pts[0]
    if (at && start)
      ms += LIFT_MS + Math.hypot(start.x - at.x, start.y - at.y) / (op.speed * 4 * pace)
    ms += pathLength(s.pts) / (op.speed * pace)
    at = s.pts[s.pts.length - 1] ?? at
  }
  return ms
}

/** Where the pen is in an op after `ms`, and how much is drawn (strokes done, and part of the next). */
export function penAt(
  op: Op,
  ms: number,
  pace = 1,
): { pen: Pt | null; done: number; part: number; mathK: number } {
  if (op.math) {
    const total = opMs(op, pace)
    const k = Math.max(0, Math.min(1, ms / total))
    const b = op.math.box
    // The pen runs along the line of maths in small loops, as if writing it.
    const x = b.x + b.w * 0.75 * k
    const y = b.y + b.h * 0.55 + Math.sin(k * 60) * b.h * 0.18
    return { pen: { x, y }, done: 0, part: 0, mathK: k }
  }
  let t = ms - (op.fills.some((f) => f.first) ? 220 : 0)
  let at: Pt | null = null
  for (let i = 0; i < op.strokes.length; i++) {
    const s = op.strokes[i]
    if (!s) continue
    const start = s.pts[0] ?? null
    if (at && start) {
      const lift = LIFT_MS + Math.hypot(start.x - at.x, start.y - at.y) / (op.speed * 4 * pace)
      if (t < lift) {
        const k = Math.max(0, t / lift)
        return {
          pen: { x: at.x + (start.x - at.x) * k, y: at.y + (start.y - at.y) * k },
          done: i,
          part: 0,
          mathK: 0,
        }
      }
      t -= lift
    }
    const len = pathLength(s.pts)
    const need = len / (op.speed * pace)
    if (t < need) {
      const part = Math.max(0, t * op.speed * pace)
      return { pen: pointAlong(s.pts, part), done: i, part, mathK: 0 }
    }
    t -= need
    at = s.pts[s.pts.length - 1] ?? at
  }
  return { pen: at, done: op.strokes.length, part: 0, mathK: 1 }
}

/** The point `dist` pixels along a polyline. */
export function pointAlong(pts: Pt[], dist: number): Pt {
  let left = dist
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    if (!a || !b) continue
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    if (left <= seg) {
      const k = seg ? left / seg : 0
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
    }
    left -= seg
  }
  return pts[pts.length - 1] ?? { x: 0, y: 0 }
}

/** The first `dist` pixels of a polyline. */
export function slicePath(pts: Pt[], dist: number): Pt[] {
  const out: Pt[] = pts[0] ? [pts[0]] : []
  let left = dist
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    if (!a || !b) continue
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    if (left >= seg) {
      out.push(b)
      left -= seg
    } else {
      const k = seg ? left / seg : 0
      out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })
      break
    }
  }
  return out
}

/** Where an op's pen starts. */
export function opStart(op: Op): Pt | null {
  if (op.math) return { x: op.math.box.x, y: op.math.box.y + op.math.box.h * 0.55 }
  return op.strokes[0]?.pts[0] ?? null
}
