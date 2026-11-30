import { describe, expect, it } from 'vitest'
import {
  boardLesson,
  cropInPixels,
  dragRect,
  flightMs,
  flightPoint,
  hasBoard,
  lessonTranscript,
  placeCard,
  rectToScreen,
  savedLesson,
  screenMarks,
  shortcutLabel,
  toScreen,
} from '@shared/buddy'
import { parseLesson } from '@shared/lesson'

const screen = { x: 0, y: 0, w: 1680, h: 1050 }

describe('screen helper coordinates', () => {
  it('maps percent of the screenshot onto the screen', () => {
    expect(toScreen([50, 50], screen)).toEqual({ x: 840, y: 525 })
    expect(toScreen([0, 100], screen)).toEqual({ x: 0, y: 1050 })
    // Out of range or broken numbers stay on the screenshot.
    expect(toScreen([140, -5], screen)).toEqual({ x: 1680, y: 0 })
    expect(toScreen([Number.NaN, 10], screen)).toEqual({ x: 0, y: 105 })
  })

  it('maps percent onto a picked area of the screen', () => {
    const area = { x: 100, y: 200, w: 400, h: 300 }
    expect(toScreen([50, 50], area)).toEqual({ x: 300, y: 350 })
  })

  it('sorts a mark rectangle whose corners come backwards', () => {
    expect(rectToScreen([60, 40, 10, 20], { x: 0, y: 0, w: 1000, h: 1000 })).toEqual({
      x: 100,
      y: 200,
      w: 500,
      h: 200,
    })
  })

  it('turns a dragged area into a crop in the picture’s own pixels', () => {
    const display = { id: 1, bounds: { x: 0, y: 0, width: 1680, height: 1050 }, scale: 2 }
    expect(cropInPixels({ x: 100, y: 50, w: 300, h: 200 }, display)).toEqual({
      x: 200,
      y: 100,
      w: 600,
      h: 400,
    })
    // Kept inside the screen.
    expect(cropInPixels({ x: 1600, y: 1000, w: 300, h: 300 }, display)).toEqual({
      x: 3200,
      y: 2000,
      w: 160,
      h: 100,
    })
  })

  it('ignores a click without a real drag', () => {
    const size = { width: 1680, height: 1050 }
    expect(dragRect({ x: 10, y: 10 }, { x: 15, y: 40 }, size)).toBeNull()
    expect(dragRect({ x: 300, y: 300 }, { x: 100, y: 100 }, size)).toEqual({
      x: 100,
      y: 100,
      w: 200,
      h: 200,
    })
  })
})

describe('pointer flight', () => {
  it('starts and ends where it should, and bends on the way', () => {
    const a = { x: 0, y: 0 }
    const b = { x: 400, y: 0 }
    expect(flightPoint(a, b, 0)).toEqual(a)
    expect(flightPoint(a, b, 1)).toEqual(b)
    expect(Math.abs(flightPoint(a, b, 0.5).y)).toBeGreaterThan(10)
  })

  it('takes longer to fly further, within limits', () => {
    expect(flightMs(0)).toBe(320)
    expect(flightMs(400)).toBeGreaterThan(flightMs(100))
    expect(flightMs(5000)).toBe(900)
  })
})

describe('board card placement', () => {
  it('moves the card away from the marks', () => {
    const size = { width: 1680, height: 1050 }
    const marks = [{ x: 60, y: 100, w: 600, h: 400 }]
    const at = placeCard({ w: 540, h: 400 }, size, marks, 408)
    const overlaps = at.x < 660 && at.x + 540 > 60 && at.y < 500 && at.y + 400 > 100
    expect(overlaps).toBe(false)
    // Never under the panel on the right.
    expect(at.x + 540).toBeLessThanOrEqual(1680 - 408)
  })
})

describe('shortcut labels', () => {
  it('reads like the Mac menu on a Mac', () => {
    expect(shortcutLabel('Control+Alt+Space', true)).toBe('⌃⌥Space')
    expect(shortcutLabel('Control+Alt+S', false)).toBe('Ctrl+Alt+S')
  })
})

describe('screen helper lessons', () => {
  const lesson = parseLesson(
    JSON.stringify({
      title: 'Check my working',
      subject: 'Physics',
      answer: '**(c)** is wrong: $s = 125$ m',
      followUps: ['Why average velocity?', 'Show me the graph'],
      scenes: [
        {
          title: 'The mistake',
          say: 'Look at this line here.',
          point: [22, 43],
          pointLabel: 's = vt',
          items: [{ t: 'mark', shape: 'cross', at: [20, 40, 30, 45], c: 'red', note: 'wrong' }],
        },
        {
          title: 'The fix',
          say: 'Use the average velocity instead.',
          point: null,
          items: [{ t: 'text', text: 's = (u+v)/2 × t' }],
        },
      ],
    }),
  )

  it('reads the pointer, the answer and the follow-ups', () => {
    expect(lesson).not.toBeNull()
    if (!lesson) return
    expect(lesson.scenes[0]?.point).toEqual([22, 43])
    expect(lesson.scenes[0]?.pointLabel).toBe('s = vt')
    expect(lesson.answer).toContain('125')
    expect(lesson.followUps).toHaveLength(2)
  })

  it('splits screen marks from board work', () => {
    if (!lesson) return
    const [first, second] = lesson.scenes
    if (!first || !second) throw new Error('scenes missing')
    expect(screenMarks(first)).toHaveLength(1)
    expect(hasBoard(first)).toBe(false)
    expect(hasBoard(second)).toBe(true)
    const board = boardLesson(lesson)
    expect(board.scenes.every((s) => s.items.every((i) => i.t !== 'mark'))).toBe(true)
    expect(board.sheets).toBeUndefined()
  })

  it('keeps the screenshot only on a saved copy, and transcribes for copying', () => {
    if (!lesson) return
    const saved = savedLesson(lesson, { src: 'data:image/jpeg;base64,AA', w: 10, h: 10 })
    expect(saved.sheets).toHaveLength(1)
    expect(lessonTranscript(lesson)).toContain('Look at this line here.')
    expect(lessonTranscript(lesson).startsWith('**(c)**')).toBe(true)
  })
})
