/**
 * The screen helper: Atlas's menu bar buddy that looks at the student's screen, points at things,
 * draws on the screen and talks them through it. No Electron here, so it can be tested on its own.
 *
 * Coordinates: the AI places everything in percent of the screenshot it was sent ([0, 0] top
 * left, [100, 100] bottom right). The screenshot is either a whole display or an area the student
 * dragged out, given as a rectangle in that display's own points (DIP), the same units the
 * helper's full-screen window uses.
 */
import { z } from 'zod'
import type { Lesson, LessonItem, LessonScene, LessonSheet } from './lesson'

/** What started a request: a quick action chip, typed words or the student's voice. */
export const BUDDY_ACTIONS = [
  'ask',
  'explain',
  'solve',
  'check',
  'model3d',
  'summarise',
  'copytext',
  'translate',
  'quiz',
] as const
export type BuddyAction = (typeof BUDDY_ACTIONS)[number]

/** The quick actions under the prompt box, with the words sent when one is tapped. */
export const QUICK_ACTIONS: { id: BuddyAction; label: string; prompt: string }[] = [
  {
    id: 'explain',
    label: 'Explain this',
    prompt: 'Explain what I am looking at, simply, and point at the important parts.',
  },
  {
    id: 'solve',
    label: 'Help me solve it',
    prompt:
      'Help me solve the question on my screen step by step. Mark the key information on the screen first, then work it out on the board.',
  },
  {
    id: 'check',
    label: 'Check my working',
    prompt:
      'Check my working on the screen. Tick what is right, cross what is wrong, and show me how to fix each mistake.',
  },
  {
    id: 'model3d',
    label: 'Show it in 3D',
    prompt:
      'Build a detailed 3D model of the main thing on my screen, label its parts and walk me through how it works.',
  },
  {
    id: 'summarise',
    label: 'Summarise',
    prompt: 'Summarise what is on my screen in a few key points I can copy into my notes.',
  },
  {
    id: 'copytext',
    label: 'Copy the text',
    prompt:
      'Transcribe the text in the screenshot exactly (keep maths as LaTeX) into the written answer so I can copy it. Keep the spoken part to one short scene.',
  },
  {
    id: 'translate',
    label: 'Translate',
    prompt: 'Translate the text on my screen into English and point out any tricky phrases.',
  },
  {
    id: 'quiz',
    label: 'Quiz me',
    prompt: 'Quiz me on what is on my screen with a couple of quick questions.',
  },
]

/** The global shortcuts, in Electron accelerator form. Control+Option avoids common app keys. */
export const BUDDY_SHORTCUTS = {
  /** Look at the screen and open the prompt box. */
  ask: 'Control+Alt+Space',
  /** Look at the screen and start listening. */
  voice: 'Control+Alt+V',
  /** Drag out the part of the screen to ask about (like Google Lens). */
  select: 'Control+Alt+S',
  /** Explain what is on screen right away. */
  explain: 'Control+Alt+E',
} as const
export type BuddyShortcut = keyof typeof BUDDY_SHORTCUTS

/** How a shortcut reads on screen: ⌃⌥Space on a Mac, Ctrl+Alt+Space elsewhere. */
export function shortcutLabel(accelerator: string, mac: boolean): string {
  if (!mac) return accelerator.replace('Control', 'Ctrl')
  const parts = accelerator.split('+')
  const keys: Record<string, string> = {
    Control: '⌃',
    Alt: '⌥',
    Option: '⌥',
    Shift: '⇧',
    Command: '⌘',
    CommandOrControl: '⌘',
    Space: 'Space',
  }
  return parts.map((p) => keys[p] ?? p).join('')
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The display a request came from, in points, and how many pixels make a point. */
export const BuddyDisplaySchema = z.object({
  id: z.number(),
  bounds: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  scale: z.number().positive(),
})
export type BuddyDisplay = z.infer<typeof BuddyDisplaySchema>

/** Why the helper was opened, sent to its window. */
export const BuddyInvokeSchema = z.object({
  /** ask: prompt box; voice: start listening; select: drag an area; explain: go at once; open: just show the panel. */
  mode: z.enum(['ask', 'voice', 'select', 'explain', 'open']),
  display: BuddyDisplaySchema,
  /** The screen as it was when the shortcut was pressed (PNG), or null when it could not be captured. */
  shot: z.instanceof(Uint8Array).nullable(),
  /** The cursor, in the display's points, so the pointer can start from it. */
  cursor: z.object({ x: z.number(), y: z.number() }),
  /** Screen Recording permission (macOS): granted, denied, not-determined, or unknown elsewhere. */
  permission: z.enum(['granted', 'denied', 'not-determined', 'restricted', 'unknown']),
})
export type BuddyInvoke = z.infer<typeof BuddyInvokeSchema>

/** A point in percent of the screenshot, as a point in the helper window. */
export function toScreen(pct: readonly [number, number], area: Rect): { x: number; y: number } {
  return {
    x: area.x + (clampPct(pct[0]) / 100) * area.w,
    y: area.y + (clampPct(pct[1]) / 100) * area.h,
  }
}

/** A mark's [x0, y0, x1, y1] in percent, as a rectangle in the helper window (corners sorted). */
export function rectToScreen(at: readonly [number, number, number, number], area: Rect): Rect {
  const a = toScreen([at[0], at[1]], area)
  const b = toScreen([at[2], at[3]], area)
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  }
}

const clampPct = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0)

/** The area dragged out in the window, as a crop of the screenshot in its own pixels. */
export function cropInPixels(area: Rect, display: BuddyDisplay): Rect {
  const k = display.scale
  return {
    x: Math.round(Math.max(0, area.x) * k),
    y: Math.round(Math.max(0, area.y) * k),
    w: Math.round(Math.min(area.w, display.bounds.width - Math.max(0, area.x)) * k),
    h: Math.round(Math.min(area.h, display.bounds.height - Math.max(0, area.y)) * k),
  }
}

/** A dragged rectangle from two corners, kept on screen. Too small to mean anything is null. */
export function dragRect(
  from: { x: number; y: number },
  to: { x: number; y: number },
  size: { width: number; height: number },
): Rect | null {
  const x0 = Math.max(0, Math.min(from.x, to.x))
  const y0 = Math.max(0, Math.min(from.y, to.y))
  const x1 = Math.min(size.width, Math.max(from.x, to.x))
  const y1 = Math.min(size.height, Math.max(from.y, to.y))
  if (x1 - x0 < 12 || y1 - y0 < 12) return null
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** The marks a scene draws on the student's screen. */
export function screenMarks(scene: LessonScene): Extract<LessonItem, { t: 'mark' }>[] {
  return scene.items.filter((i): i is Extract<LessonItem, { t: 'mark' }> => i.t === 'mark')
}

/** Whether a scene has anything for the floating board card (working, a diagram or a model). */
export function hasBoard(scene: LessonScene): boolean {
  return (
    scene.model !== null ||
    scene.graph !== null ||
    scene.items.some((i) => i.t !== 'mark' && i.t !== 'zoom' && i.t !== 'focus' && i.t !== 'remove')
  )
}

/** The lesson the board card plays: the same scenes, without the screen marks or the screenshot. */
export function boardLesson(lesson: Lesson): Lesson {
  const { sheets: _sheets, ...rest } = lesson
  return {
    ...rest,
    scenes: lesson.scenes.map((s) => ({
      ...s,
      sheet: null,
      items: s.items.filter((i) => i.t !== 'mark' && i.t !== 'zoom'),
    })),
  }
}

/**
 * Where the board card goes: the corner of the screen that covers the fewest marks, keeping clear
 * of the panel on the right. Returns its top-left corner.
 */
export function placeCard(
  card: { w: number; h: number },
  screen: { width: number; height: number },
  avoid: Rect[],
  panelWidth: number,
): { x: number; y: number } {
  const margin = 24
  const right = screen.width - panelWidth - margin - card.w
  const bottom = screen.height - margin - card.h
  const spots = [
    { x: margin, y: margin + 28 },
    { x: margin, y: bottom },
    { x: Math.max(margin, right), y: margin + 28 },
    { x: Math.max(margin, right), y: bottom },
    { x: Math.max(margin, (screen.width - panelWidth - card.w) / 2), y: bottom },
  ]
  let best = spots[0] ?? { x: margin, y: margin }
  let bestCover = Infinity
  for (const spot of spots) {
    const r = { x: spot.x, y: spot.y, w: card.w, h: card.h }
    const cover = avoid.reduce((sum, a) => sum + overlap(r, a), 0)
    if (cover < bestCover - 1) {
      best = spot
      bestCover = cover
    }
  }
  return best
}

function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? w * h : 0
}

/**
 * A curved flight path for the pointer, like a hand moving across a desk: a quadratic Bézier
 * whose control point is lifted to one side. `k` is 0 to 1 along the flight.
 */
export function flightPoint(
  from: { x: number; y: number },
  to: { x: number; y: number },
  k: number,
): { x: number; y: number } {
  const t = Math.max(0, Math.min(1, k))
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dist = Math.hypot(dx, dy)
  const lift = Math.min(160, dist * 0.3)
  // Bend to the left of the direction of travel, so arcs read as deliberate.
  const cx = (from.x + to.x) / 2 + (dist ? (-dy / dist) * lift : 0)
  const cy = (from.y + to.y) / 2 + (dist ? (dx / dist) * lift : 0) - lift * 0.3
  const u = 1 - t
  return {
    x: u * u * from.x + 2 * u * t * cx + t * t * to.x,
    y: u * u * from.y + 2 * u * t * cy + t * t * to.y,
  }
}

/** How long the pointer takes to fly a distance: quick for short hops, never sluggish. */
export function flightMs(distance: number): number {
  return Math.round(Math.min(900, Math.max(320, 260 + distance * 0.55)))
}

/** The screenshot as a sheet for a saved lesson, so the Explainer can replay it with its marks. */
export function savedLesson(lesson: Lesson, sheet: LessonSheet): Lesson {
  return { ...lesson, sheets: [sheet] }
}

/** The words of a lesson, for the panel's transcript and for copying. */
export function lessonTranscript(lesson: Lesson): string {
  const spoken = lesson.scenes
    .map((s) => s.say.trim())
    .filter(Boolean)
    .join('\n\n')
  return lesson.answer?.trim() ? `${lesson.answer.trim()}\n\n${spoken}` : spoken
}

/**
 * How much of the screen changed between two small greyscale pictures of it (0 to 1): the share
 * of cells whose brightness moved by more than a little. Used to notice that the student did the
 * step Atlas showed them, without reacting to a blinking caret.
 */
export function screenChange(a: ArrayLike<number>, b: ArrayLike<number>, tolerance = 22): number {
  const n = Math.min(a.length, b.length)
  if (!n) return 0
  let changed = 0
  for (let i = 0; i < n; i++) if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) > tolerance) changed++
  return changed / n
}

/** The share of the screen that has to change before Atlas moves on to the next step. */
export const STEP_CHANGE = 0.012
/** Atlas stops guiding after this many steps and lets the student carry on. */
export const MAX_GUIDE_STEPS = 8

/** The question Atlas asks itself after the student did a step. */
export function guidePrompt(prefix: string, goal: string, steps: string[]): string {
  const done = steps.map((s, i) => `${i + 1}. ${s}`).join('\n')
  return `${prefix} My goal: "${goal}".\nSteps I have done so far:\n${done}\nI just did the last one and this is my screen now. Show me only the next step: point at exactly where I click and set "click": true on that scene. Keep "guide" with the same goal. If I have reached the goal, say so briefly and set "guide": {"goal": the same, "done": true}.`
}

/** How busy each cell of the screen is (0 empty to 1 full of detail), row by row. */
export interface BusyMap {
  cols: number
  rows: number
  cells: ArrayLike<number>
}

/**
 * Where to lay a sheet of size `want` so it covers as little of the student's page as possible:
 * the emptiest spot (by `busy`), never over the marks or pointer targets (`avoid`) and clear of
 * the helper's panel on the right (`right` pixels).
 */
export function placePaper(
  want: { w: number; h: number },
  size: { width: number; height: number },
  busy: BusyMap | null,
  avoid: Rect[],
  right: number,
): { x: number; y: number } {
  const margin = 16
  const maxX = Math.max(margin, size.width - right - want.w - margin)
  const maxY = Math.max(margin, size.height - want.h - margin)
  let best = { x: margin, y: Math.max(margin, (size.height - want.h) / 2), score: Infinity }
  // A grid of spots, plus the spots just beside each thing to keep clear of.
  const xs = new Set<number>([margin, maxX])
  const ys = new Set<number>([margin, maxY])
  for (let i = 0; i <= 24; i++) xs.add(margin + ((maxX - margin) * i) / 24)
  for (let i = 0; i <= 16; i++) ys.add(margin + ((maxY - margin) * i) / 16)
  for (const r of avoid) {
    xs.add(r.x + r.w + 12)
    xs.add(r.x - want.w - 12)
    ys.add(r.y + r.h + 12)
    ys.add(r.y - want.h - 12)
  }
  const inX = [...xs].filter((x) => x >= margin && x <= maxX)
  const inY = [...ys].filter((y) => y >= margin && y <= maxY)
  for (const y of inY)
    for (const x of inX) {
      let score = 0
      for (const r of avoid) {
        const ox = Math.max(0, Math.min(x + want.w, r.x + r.w) - Math.max(x, r.x))
        const oy = Math.max(0, Math.min(y + want.h, r.y + r.h) - Math.max(y, r.y))
        score += ((ox * oy) / Math.max(1, r.w * r.h)) * 1000
      }
      if (busy && busy.cols && busy.rows) {
        const cw = size.width / busy.cols
        const ch = size.height / busy.rows
        const c0 = Math.floor(x / cw)
        const c1 = Math.min(busy.cols - 1, Math.floor((x + want.w) / cw))
        const r0 = Math.floor(y / ch)
        const r1 = Math.min(busy.rows - 1, Math.floor((y + want.h) / ch))
        for (let r = r0; r <= r1; r++)
          for (let c = c0; c <= c1; c++) score += busy.cells[r * busy.cols + c] ?? 0
      }
      if (score < best.score) best = { x, y, score }
    }
  return { x: Math.round(best.x), y: Math.round(best.y) }
}

/**
 * A model box moved clear of the paper, into the widest free strip beside it (left, right or
 * below), keeping roughly its shape. Unchanged when it already misses the paper.
 */
export function besidePaper(box: Rect, paper: Rect, area: Rect, avoid: Rect | null): Rect {
  const gap = 20
  const hits = (a: Rect): boolean =>
    a.x < paper.x + paper.w + gap &&
    a.x + a.w + gap > paper.x &&
    a.y < paper.y + paper.h + gap &&
    a.y + a.h + gap > paper.y
  if (!hits(box)) return box
  const right = avoid ? Math.min(area.x + area.w, avoid.x - gap) : area.x + area.w
  const strips: Rect[] = [
    { x: area.x, y: area.y, w: paper.x - gap - area.x, h: area.h },
    { x: paper.x + paper.w + gap, y: area.y, w: right - (paper.x + paper.w + gap), h: area.h },
    {
      x: area.x,
      y: paper.y + paper.h + gap,
      w: right - area.x,
      h: area.y + area.h - (paper.y + paper.h + gap),
    },
  ].filter((r) => r.w > 200 && r.h > 160)
  const best = strips.sort((a, b) => b.w * b.h - a.w * a.h)[0]
  if (!best) return box
  const ratio = box.h / Math.max(1, box.w)
  const w = Math.min(best.w, best.h / ratio, 900)
  const h = Math.min(best.h, w * ratio)
  return { x: best.x + (best.w - w) / 2, y: best.y + (best.h - h) / 2, w, h }
}
