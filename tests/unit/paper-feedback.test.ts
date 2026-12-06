import { describe, expect, it } from 'vitest'
import {
  batchItems,
  feedbackMarkdown,
  markMultipleChoice,
  readMarks,
  readTranscription,
  totalScore,
  type MarkItem,
} from '../../src/shared/paper-feedback'

const item = (key: string, extra: Partial<MarkItem> = {}): MarkItem => ({
  key,
  questionId: `q-${key}`,
  title: `Question ${key}`,
  marks: 3,
  questionMd: 'Explain why.',
  guideMd: 'One mark per point.',
  mcAnswer: null,
  given: 'Because of the bonds.',
  ...extra,
})

describe('marking a whole paper', () => {
  it('marks a right multiple-choice answer itself and leaves wrong ones for the AI', () => {
    const mc = item('A1', { marks: 1, mcAnswer: 'C', given: 'c' })
    expect(markMultipleChoice(mc)?.score).toBe(1)
    expect(markMultipleChoice({ ...mc, given: 'B' })).toBeNull()
    expect(markMultipleChoice({ ...mc, mcAnswer: null })).toBeNull()
  })

  it('batches by marks and count', () => {
    const items = Array.from({ length: 8 }, (_, i) => item(`B${i}`, { marks: 6 }))
    const batches = batchItems(items, 20, 6)
    expect(batches.map((b) => b.length)).toEqual([3, 3, 2])
  })

  it('reads the reply tolerantly, clamps scores and flags blanks', () => {
    const items = [item('B1'), item('B2', { given: '' })]
    const reply = `Here you go:
[{"key":"b1","score":5,"type":"none","good":["named the bond"],"lost":[],"improved":"","memorise":[]},
 {"key":"B2","score":0,"type":"concept","lost":["blank (-3)"],"improved":"The answer.","memorise":["A fact"]},
 {"key":"Z9","score":1}]`
    const marks = readMarks(reply, items)
    expect(marks).toHaveLength(2)
    expect(marks[0]?.score).toBe(3)
    expect(marks[0]?.type).toBe('none')
    expect(marks[1]?.type).toBe('unanswered')
    expect(totalScore(marks)).toBe(3)
    expect(readMarks('not json', items)).toEqual([])
  })

  it('reads a scan transcription by key', () => {
    const items = [item('A1'), item('B1')]
    expect(
      readTranscription('[{"key":"a1","answer":"C"},{"key":"X","answer":"?"}]', items),
    ).toEqual({
      A1: 'C',
    })
  })

  it('writes a feedback sheet with the marks table, improved answers and a memorise sheet', () => {
    const items = [item('B1'), item('B2')]
    const results = readMarks(
      '[{"key":"B1","score":3},{"key":"B2","score":1,"type":"command_term","lost":["Described, did not explain (-2)"],"improved":"Because X, so Y.","memorise":["Explain = cause and effect"]}]',
      items,
    )
    const md = feedbackMarkdown({
      title: '2025 Chemistry',
      subject: 'Chemistry',
      at: Date.UTC(2026, 11, 6),
      score: 4,
      max: 6,
      items,
      results,
      summaryMd: '### How it went\nGood start.',
    })
    expect(md).toContain('**4 / 6 (67%)**')
    expect(md).toContain('| Question B2 | 1 / 3 | Did not answer the command term |')
    expect(md).toContain('### Question B1 · 3 / 3 ✓')
    expect(md).toContain('> [!solution] Improved response\n> Because X, so Y.')
    expect(md).toContain('## Memorise sheet')
    expect(md).toContain('> - Explain = cause and effect')
    expect(md).toContain('**Where the marks went:** Did not answer the command term (2 marks)')
  })
})
