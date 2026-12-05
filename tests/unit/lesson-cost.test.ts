import { describe, expect, it } from 'vitest'
import { parseLine } from '../../src/main/ai/adapters/claude-code/cli'
import {
  applyScenePatch,
  issueScenes,
  scenesText,
  tidyLessonText,
} from '../../src/shared/lesson-audit'
import { parseLesson } from '../../src/shared/lesson'

const lesson = JSON.stringify({
  title: 'Swing',
  scenes: [
    {
      say: 'A ball.',
      model: { objects: [{ k: 'sphere', id: 'ball', at: [0, 0, 1], r: 0.5 }] },
      show: ['ball@1', 'ghost'],
    },
    { say: 'Off the board.', items: [{ t: 'label', at: [140, -20], text: 'far' }] },
    { say: 'Third.', glow: ['ball'], move: [{ id: 'nope', to: [1, 1, 1] }] },
  ],
})

describe('cheaper lesson fix-ups', () => {
  it('fixes unknown 3D ids and off-board items without asking the AI', () => {
    const fixed = parseLesson(tidyLessonText(lesson))
    expect(fixed?.scenes[0]?.directions.show).toEqual(['ball@1'])
    expect(fixed?.scenes[2]?.directions.glow).toEqual(['ball'])
    expect(fixed?.scenes[2]?.directions.move).toEqual([])
    const item = fixed?.scenes[1]?.items[0]
    expect(item && 'at' in item ? item.at : null).toEqual([98, 2])
  })

  it('leaves a clean lesson untouched', () => {
    const clean = JSON.stringify({ title: 'x', scenes: [{ say: 'hi' }] })
    expect(tidyLessonText(clean)).toBe(clean)
  })

  it('asks for and applies only the scenes with problems', () => {
    expect(issueScenes(['Scene 3: a overlaps b', 'Scene 1: x', 'Scene 3: y'])).toEqual([1, 3])
    expect(JSON.parse(scenesText(lesson, [2]) ?? '{}').scenes['2'].say).toBe('Off the board.')
    const patched = applyScenePatch(lesson, '```json\n{"scenes":{"2":{"say":"Fixed."}}}\n```')
    const out = parseLesson(patched ?? '')
    expect(out?.scenes.map((s) => s.say)).toEqual(['A ball.', 'Fixed.', 'Third.'])
    expect(applyScenePatch(lesson, 'no json here')).toBeNull()
  })
})

describe('token usage from Claude Code', () => {
  it('reads input (with cache) and output tokens from the result line', () => {
    const line = JSON.stringify({
      type: 'result',
      result: 'ok',
      usage: {
        input_tokens: 10,
        cache_read_input_tokens: 1000,
        cache_creation_input_tokens: 200,
        output_tokens: 500,
      },
    })
    expect(parseLine(line).final?.usage).toEqual({ input: 1210, output: 500 })
  })
})

describe('smaller prompts', () => {
  it('keeps only the board in play and the narration before it for a follow-up', async () => {
    const { followUpContext } = await import('../../src/shared/lesson-audit')
    const text = JSON.stringify({
      title: 'T',
      scenes: [
        { say: 'one', items: [{ t: 'text', text: 'a' }], model: { objects: [{ k: 'axes' }] } },
        { say: 'two', clear: true, items: [{ t: 'text', text: 'b' }] },
        { say: 'three', items: [{ t: 'text', text: 'c' }] },
        { say: 'four', items: [{ t: 'text', text: 'd' }] },
      ],
    })
    const out = JSON.parse(followUpContext(text, 2).replace(/^```atlas-lesson\n|\n```$/g, ''))
    expect(out.scenes).toHaveLength(3)
    expect(out.scenes[0]).toEqual({ say: 'one' })
    expect(out.scenes[2].items).toHaveLength(1)
  })

  it('sends the 3D rules only when the question could use them', async () => {
    const { lessonSystemPrompt, mightWant3d } = await import('../../src/main/ai/prompts/lesson')
    const base = { subject: null, level: null, style: 'clear' as const, exam: false }
    expect(mightWant3d({ prompt: 'why does a cricket ball swing' })).toBe(true)
    expect(mightWant3d({ prompt: 'solve 2x + 3 = 7' })).toBe(false)
    expect(mightWant3d({ prompt: 'anything', look: '3d' })).toBe(true)
    const without = lessonSystemPrompt({ ...base, wants3d: false })
    const withIt = lessonSystemPrompt({ ...base, wants3d: true })
    expect(without).not.toContain('3D models:')
    expect(withIt).toContain('3D models:')
    expect(withIt.length - without.length).toBeGreaterThan(3000)
  })
})

describe('screen helper layout', () => {
  it('moves a 3D model off the written card into free space', async () => {
    const { besidePaper } = await import('../../src/shared/buddy')
    const area = { x: 0, y: 0, w: 1600, h: 900 }
    const paper = { x: 100, y: 100, w: 600, h: 700 }
    const out = besidePaper({ x: 300, y: 200, w: 600, h: 450 }, paper, area, null)
    expect(out.x).toBeGreaterThanOrEqual(paper.x + paper.w)
    expect(out.w / out.h).toBeCloseTo(600 / 450, 1)
    const clear = { x: 800, y: 100, w: 500, h: 400 }
    expect(besidePaper(clear, paper, area, null)).toBe(clear)
  })
})
