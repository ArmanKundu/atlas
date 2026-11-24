import { describe, expect, it } from 'vitest'
import { compileWithSliders, parseLesson, withoutSheet } from '../../src/shared/lesson'
import { lessonSystemPrompt } from '../../src/main/ai/prompts/lesson'

const page = { src: 'data:image/jpeg;base64,AAAA', w: 800, h: 600 }

describe('marked-up question pages', () => {
  it('reads marks, zooms and sliders, and keeps the pages Atlas added', () => {
    const lesson = parseLesson(
      JSON.stringify({
        title: 'T',
        sheets: [page, page],
        scenes: [
          {
            say: 'Look here.',
            items: [
              { t: 'mark', shape: 'circle', at: [10, 10, 30, 20], page: 2, note: 'given' },
              { t: 'zoom', at: [0, 0, 50, 50] },
              { t: 'slider', name: 'a', min: 0, max: 5, value: 2 },
              { t: 'slider', name: 'x', min: 0, max: 5, value: 2 },
            ],
            mood: 'thinking',
          },
        ],
      }),
    )
    expect(lesson?.sheets).toHaveLength(2)
    const scene = lesson?.scenes[0]
    expect(scene?.sheet).toBe(true)
    expect(scene?.mood).toBe('thinking')
    // "x" is the graph's own variable, so it is never a slider.
    expect(scene?.items.map((i) => i.t)).toEqual(['mark', 'zoom', 'slider'])
    const mark = scene?.items[0]
    expect(mark?.t === 'mark' && mark.page).toBe(2)
    expect(lesson && withoutSheet(lesson).sheets).toBeUndefined()
  })

  it('ignores a page that is not an image', () => {
    const lesson = parseLesson(
      JSON.stringify({
        title: 'T',
        sheets: [{ src: 'javascript:alert(1)', w: 1, h: 1 }],
        scenes: [{ say: 'Hi' }],
      }),
    )
    expect(lesson?.sheets).toBeUndefined()
  })

  it('redraws curves with slider values', () => {
    const f = compileWithSliders('a*(x-1)^2', { a: 2 })
    expect(f?.(3)).toBe(8)
    expect(compileWithSliders('x^2', {})?.(3)).toBe(9)
  })

  it('tells the AI how to mark the pages, and to cover every question of a test', () => {
    const base = { subject: null, level: null, style: 'clear' as const, exam: false }
    expect(lessonSystemPrompt(base)).not.toContain('"t":"mark"')
    expect(lessonSystemPrompt({ ...base, sheetPages: 1 })).toContain('"t":"mark"')
    expect(lessonSystemPrompt({ ...base, sheetPages: 3 })).toContain('EVERY question')
  })
})
