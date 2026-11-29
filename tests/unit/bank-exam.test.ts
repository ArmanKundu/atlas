import { describe, expect, it } from 'vitest'
import { buildBankExam, type BankQuestion } from '../../src/shared/bank-exam'
import { parseExam } from '../../src/shared/exam-format'

const q = (id: string, extra: Partial<BankQuestion> = {}): BankQuestion => ({
  id,
  year: null,
  paper: null,
  number: null,
  marks: null,
  stemMd: `Question ${id}`,
  parts: [],
  topicIds: [],
  qtype: null,
  mc: {},
  sampleMd: null,
  ...extra,
})
const mcq = (id: string) =>
  q(id, { mc: { answer: 'B', options: ['A', 'B', 'C', 'D'] }, stemMd: `Pick ${id}\n\nA. 1\nB. 2` })

describe('exam from the question bank', () => {
  it('puts untried and weak questions first', () => {
    const exam = buildBankExam({
      title: 'Practice',
      questions: [mcq('done'), mcq('weak'), mcq('new')],
      answers: [],
      attempts: [
        { questionId: 'done', score: 1, max: 1, createdAt: 1 },
        { questionId: 'weak', score: 0, max: 1, createdAt: 1 },
      ],
      topicIds: [],
      multipleChoice: 2,
      extendedMarks: 0,
    })
    expect(exam.questionIds).toEqual(['new', 'weak'])
  })

  it('fills written marks without going far over', () => {
    const exam = buildBankExam({
      title: 'Practice',
      questions: [q('a', { marks: 6 }), q('b', { marks: 10 }), q('c', { marks: 3 })],
      answers: [],
      attempts: [],
      topicIds: [],
      multipleChoice: 0,
      extendedMarks: 10,
    })
    expect(exam.extendedMarks).toBe(9)
    expect(exam.questionIds).toEqual(['a', 'c'])
  })

  it('filters by topic and writes a paper the layout can read', () => {
    const exam = buildBankExam({
      title: 'Calculus',
      questions: [
        q('x', {
          topicIds: ['t1'],
          parts: [
            { part: 'a', marks: 2, text: 'Find f′(x).' },
            { part: 'b', marks: 1, text: 'Hence…' },
          ],
          year: 2023,
          number: '4',
        }),
        q('y', { topicIds: ['t2'], marks: 2 }),
        mcq('m'),
      ],
      answers: [{ questionId: 'x', kind: 'official_solution', contentMd: 'Use the chain rule.' }],
      attempts: [],
      topicIds: ['t1'],
      multipleChoice: 5,
      extendedMarks: 20,
    })
    expect(exam.questionIds).toEqual(['x'])
    expect(exam.bodyMd).toContain('### Question 1 (3 marks)')
    expect(exam.bodyMd).toContain('**a.** Find f′(x). (2 marks)')
    expect(exam.solutionsMd).toContain('_From 2023 Q4._')
    expect(exam.solutionsMd).toContain('Use the chain rule.')
    const parsed = parseExam(exam.bodyMd)
    expect(parsed.structured).toBe(true)
    expect(parsed.sections[0]?.questions[0]?.marks).toBe(3)
    expect(parsed.sections[0]?.questions[0]?.chunks.map((c) => c.marks)).toEqual([0, 2, 1])
  })
})
