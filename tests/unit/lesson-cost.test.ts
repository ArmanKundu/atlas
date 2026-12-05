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
