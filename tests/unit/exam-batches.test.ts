import { describe, expect, it } from 'vitest'
import { defaultSpec, formatById, scaleSections } from '../../src/shared/vcaa-format'
import { composeExam } from '../../src/shared/exam-compose'
import {
  batchPrompt,
  mergeBatches,
  parseOutline,
  planBatches,
  readBatch,
} from '../../src/shared/exam-batches'

const chemistry = formatById('chemistry')
const methods1 = formatById('methods-1')

describe('exam pieces', () => {
  it('splits a full paper into small pieces that add up to the spec', () => {
    if (!chemistry) throw new Error('no chemistry format')
    const spec = defaultSpec(chemistry)
    const batches = planBatches(chemistry, spec)
    expect(batches.length).toBeGreaterThan(3)
    spec.sections.forEach((s, i) => {
      const mine = batches.filter((b) => b.section === i)
      expect(mine.reduce((n, b) => n + b.questions, 0)).toBe(s.questions)
      expect(mine.reduce((n, b) => n + b.marks, 0)).toBe(s.marks)
    })
    expect(batches.every((b) => b.questions <= 10)).toBe(true)
  })

  it('keeps a short paper in one piece and skips empty sections', () => {
    if (!methods1) throw new Error('no methods format')
    const spec = { ...defaultSpec(methods1), sections: scaleSections(methods1, 15) }
    const batches = planBatches(methods1, spec)
    expect(batches).toHaveLength(1)
    const empty = { ...spec, sections: spec.sections.map((s) => ({ ...s, questions: 0 })) }
    expect(planBatches(methods1, empty)).toHaveLength(0)
  })

  it('gives each piece its own outline lines and lists the others', () => {
    if (!chemistry) throw new Error('no chemistry format')
    const spec = defaultSpec(chemistry)
    const batches = planBatches(chemistry, spec)
    const outline = parseOutline(
      `Here: {"A": ${JSON.stringify(Array.from({ length: 30 }, (_, i) => `mc topic ${i + 1}`))}, "B": ${JSON.stringify(Array.from({ length: 10 }, (_, i) => `written topic ${i + 1}`))}}`,
    )
    const first = batches[0]
    if (!first) throw new Error('no batch')
    const prompt = batchPrompt(chemistry, spec, first, batches, outline)
    expect(prompt).toContain('1. mc topic 1')
    expect(prompt).toContain('- mc topic 11')
    expect(prompt).not.toContain('## Section B')
    expect(parseOutline('not json')).toEqual({})
  })

  it('merges the pieces back in order for the composer', () => {
    if (!methods1) throw new Error('no methods format')
    const spec = { ...defaultSpec(methods1), sections: [{ letter: '', questions: 4, marks: 40 }] }
    const batches = planBatches(methods1, spec)
    expect(batches.length).toBe(2)
    const reply = (n: number): string =>
      `# T\n## Questions\n### Question 1 (5 marks)\nQ${n}a\n### Question 2 (5 marks)\nQ${n}b\n===SOLUTIONS===\n## Questions\n### Question 1\nS${n}a\n### Question 2\nS${n}b`
    const [b0, b1] = batches
    if (!b0 || !b1) throw new Error('no batches')
    const merged = mergeBatches(methods1, [
      { batch: b1, questions: readBatch(reply(2)) },
      { batch: b0, questions: readBatch(reply(1)) },
    ])
    const out = composeExam(methods1, 'Test', { sections: [[]], questionIds: [] }, merged)
    expect(out.bodyMd.indexOf('Q1a')).toBeLessThan(out.bodyMd.indexOf('Q2b'))
    expect(out.bodyMd).toContain('### Question 4')
    expect(out.solutionsMd).toContain('S2b')
  })
})

describe('study design topics', () => {
  it('adds the areas for the chosen units, skipping ones already there', async () => {
    const { courseTopicRows } = await import('../../src/shared/vcaa')
    const course = {
      source: 'Study design',
      areas: [
        { unit: 1, code: '1.1', title: 'Early', topics: [{ title: 'A', points: [] }] },
        {
          unit: 3,
          code: '3-4.1',
          title: 'Calculus',
          topics: [
            { title: 'Derivatives', points: ['rules'] },
            { title: 'Integrals', points: [] },
          ],
        },
        { unit: 3, code: '3-4.2', title: 'Stats', topics: [{ title: 'Inference', points: [] }] },
      ],
    }
    const rows = courseTopicRows(course, '34', new Set(['3-4.2']))
    expect(rows.map((r) => r.title)).toEqual(['Calculus', 'Derivatives', 'Integrals'])
    expect(rows[1]?.parent).toBe(0)
    expect(rows[1]?.notes).toBe('- rules')
    expect(courseTopicRows(course, 'all', new Set())[0]?.title).toBe('Unit 1: Early')
  })
})
