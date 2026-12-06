import { describe, expect, it } from 'vitest'
import {
  buildBankExam,
  origin,
  solutionFor,
  tidyReport,
  type BankQuestion,
} from '../../src/shared/bank-exam'
import { parseSpectrumSpec } from '../../src/shared/figures'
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
    expect(exam.solutionsMd).toContain('_From 2023, Question 4._')
    expect(exam.solutionsMd).toContain('Use the chain rule.')
    const parsed = parseExam(exam.bodyMd)
    expect(parsed.structured).toBe(true)
    expect(parsed.sections[0]?.questions[0]?.marks).toBe(3)
    expect(parsed.sections[0]?.questions[0]?.chunks.map((c) => c.marks)).toEqual([0, 2, 1])
  })
})

describe('marking guide text', () => {
  it('turns examiner report marks into bullets and pulls out common errors', () => {
    const out = tidyReport(
      'The first mark was awarded for n(CO2) = 2.0 mol. The second mark was awarded for the mass, 88 g. One of the most common errors was using 12 for the molar mass.',
    )
    expect(out).toContain('- **Mark 1:** N(CO2) = 2.0 mol.')
    expect(out).toContain('- **Mark 2:** The mass, 88 g.')
    expect(out).toContain('**Common errors:** One of the most common errors was using 12')
  })

  it('skips an overlong report on a multiple-choice question and prefers shared explanations', () => {
    const mc = q('m', { qtype: 'mc', mc: { answer: 'A' } })
    const long = { questionId: 'm', kind: 'examiner_report', contentMd: 'x '.repeat(600) }
    const sample = { questionId: 'm', kind: 'sample', contentMd: 'Oxygen is reduced.' }
    expect(solutionFor(mc, [long, sample])).toBe('**A**\n\nOxygen is reduced.')
    expect(solutionFor({ ...mc, optionsMd: '**A** — Correct.' }, [sample])).toBe(
      '**A**\n\n**A** — Correct.',
    )
  })

  it('names the paper and section a past question came from', () => {
    expect(origin(q('a', { label: '2026 VCAA Exam (NHT)', section: 'A', number: '1' }))).toBe(
      '_From 2026 VCAA Exam (NHT), Section A, Question 1._\n\n',
    )
  })
})

describe('spectrum figures', () => {
  it('reads a spectrum block and rejects nonsense', () => {
    const spec = parseSpectrumSpec('{"type":"hnmr","tms":true,"peaks":[{"x":1.2,"split":3}]}')
    expect(spec?.peaks[0]?.split).toBe(3)
    expect(spec?.peaks[0]?.y).toBe(0.6)
    expect(parseSpectrumSpec('{"type":"uv","peaks":[]}')).toBeNull()
  })
})
