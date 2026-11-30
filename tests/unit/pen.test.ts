import { describe, expect, it } from 'vitest'
import { guidePrompt, placePaper, screenChange, STEP_CHANGE } from '@shared/buddy'
import { parseLesson } from '@shared/lesson'
import {
  markOp,
  opMs,
  paperOps,
  pathLength,
  penAt,
  slicePath,
  textStrokes,
  textWidth,
  wrapText,
} from '@shared/pen'

const screen = { width: 1600, height: 1000 }
const area = { x: 0, y: 0, w: 1600, h: 1000 }

describe('pen handwriting', () => {
  it('writes letters as strokes laid out left to right', () => {
    const strokes = textStrokes('Hi', { x: 100, y: 100 }, 20, '#000')
    expect(strokes.length).toBeGreaterThan(1)
    const xs = strokes.flatMap((s) => s.pts.map((p) => p.x))
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(99)
    expect(Math.max(...xs)).toBeLessThan(100 + textWidth('Hi', 20) + 2)
    // Capitals sit inside the line height.
    const ys = strokes.flatMap((s) => s.pts.map((p) => p.y))
    expect(Math.min(...ys)).toBeGreaterThan(95)
    expect(Math.max(...ys)).toBeLessThan(126)
  })

  it('gets wider with more text and wraps long lines', () => {
    expect(textWidth('ab', 20)).toBeLessThan(textWidth('abcd', 20))
    const lines = wrapText('the quick brown fox jumps over the lazy dog', 160, 20)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(textWidth(line, 20)).toBeLessThanOrEqual(160 + 1)
  })

  it('writes symbols it has no glyph for instead of dropping the line', () => {
    expect(textStrokes('v = u + at → 12 m/s²', { x: 0, y: 0 }, 18, '#000').length).toBeGreaterThan(
      5,
    )
  })
})

describe('pen timing', () => {
  const op = markOp(
    { t: 'mark', shape: 'underline', at: [10, 50, 40, 52], c: 'red', page: 1, note: '' },
    area,
    screen,
    'k',
  )

  it('starts at the beginning, ends with every stroke drawn', () => {
    const begin = penAt(op, 0)
    expect(begin.done).toBe(0)
    const end = penAt(op, opMs(op) + 10)
    expect(end.done).toBe(op.strokes.length)
  })

  it('draws faster at a quicker pace', () => {
    expect(opMs(op, 2)).toBeLessThan(opMs(op, 1))
  })

  it('cuts a stroke part way along', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]
    const half = slicePath(line, 50)
    expect(half.at(-1)).toEqual({ x: 50, y: 0 })
    expect(pathLength(half)).toBeCloseTo(50)
  })
})

describe('marks and paper', () => {
  it('turns every kind of mark into pen work on the screen', () => {
    for (const shape of [
      'circle',
      'underline',
      'cross',
      'tick',
      'arrow',
      'box',
      'highlight',
      'sticky',
    ] as const) {
      const op = markOp(
        { t: 'mark', shape, at: [20, 20, 40, 30], c: 'blue', note: 'here', page: 1 },
        area,
        screen,
        shape,
      )
      expect(op.layer).toBe('screen')
      expect(op.strokes.length + op.fills.length).toBeGreaterThan(0)
    }
  })

  it('lays working and a diagram out on the paper, inside it', () => {
    const lesson = parseLesson(
      JSON.stringify({
        title: 'Graph',
        scenes: [
          {
            title: 'Speed',
            say: 'Here is the graph.',
            items: [
              { t: 'text', text: 'v = u + at' },
              { t: 'line', from: [10, 10], to: [90, 80], c: 'blue' },
            ],
          },
        ],
      }),
    )
    if (!lesson) throw new Error('lesson did not parse')
    const paper = { x: 200, y: 100, w: 600, h: 500 }
    const { ops } = paperOps(lesson.scenes, paper)
    const pts = (ops[0] ?? []).flatMap((o) => o.strokes.flatMap((s) => s.pts))
    expect(pts.length).toBeGreaterThan(0)
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(paper.x - 4)
      expect(p.x).toBeLessThanOrEqual(paper.x + paper.w + 4)
      expect(p.y).toBeGreaterThanOrEqual(paper.y - 4)
      expect(p.y).toBeLessThanOrEqual(paper.y + paper.h + 4)
    }
  })
})

describe('guided steps', () => {
  it('notices a real change on the screen but not a blinking caret', () => {
    const a = new Uint8Array(9000).fill(200)
    const caret = Uint8Array.from(a)
    for (let i = 0; i < 20; i++) caret[i] = 0
    expect(screenChange(a, caret)).toBeLessThan(STEP_CHANGE)
    const page = Uint8Array.from(a)
    for (let i = 0; i < 2000; i++) page[i] = 30
    expect(screenChange(a, page)).toBeGreaterThan(STEP_CHANGE)
  })

  it('asks for the next step with the goal and the steps done', () => {
    const prompt = guidePrompt('Keep guiding me.', 'open my history', ['Click the menu'])
    expect(prompt.startsWith('Keep guiding me.')).toBe(true)
    expect(prompt).toContain('open my history')
    expect(prompt).toContain('1. Click the menu')
  })

  it('reads the guide, the click and where the board goes', () => {
    const lesson = parseLesson(
      JSON.stringify({
        title: 'History',
        guide: { goal: 'find history' },
        board: [50, 10, 95, 80],
        scenes: [{ title: 'Menu', say: 'Click this.', point: [5, 5], click: true, items: [] }],
      }),
    )
    expect(lesson?.guide).toEqual({ goal: 'find history', done: false })
    expect(lesson?.scenes[0]?.click).toBe(true)
    expect(lesson?.board).toEqual([50, 10, 95, 80])
  })
})

describe('placing the paper', () => {
  it('lays the paper over the empty part of the screen', () => {
    // The left half is full of text, the right half is empty.
    const cols = 20
    const rows = 10
    const cells = Array.from({ length: cols * rows }, (_, i) => (i % cols < 10 ? 1 : 0))
    const at = placePaper(
      { w: 500, h: 400 },
      { width: 1600, height: 1000 },
      { cols, rows, cells },
      [],
      0,
    )
    expect(at.x).toBeGreaterThanOrEqual(780)
  })

  it('stays off the marks and the panel', () => {
    const at = placePaper(
      { w: 340, h: 300 },
      { width: 1600, height: 1000 },
      null,
      [{ x: 0, y: 0, w: 800, h: 1000 }],
      400,
    )
    expect(at.x).toBeGreaterThanOrEqual(800)
    expect(at.x + 340).toBeLessThanOrEqual(1200)
  })
})
