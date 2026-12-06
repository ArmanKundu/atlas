import { describe, expect, it } from 'vitest'
import {
  EXAM_FORMATS,
  defaultSpec,
  formatById,
  formatMarks,
  formatsForSubject,
  readSharedExam,
  scaleSections,
  specFingerprint,
  specPrompt,
  writeSharedExam,
} from '../../src/shared/vcaa-format'
import {
  composeExam,
  pairSolutions,
  pickFromBank,
  remainingSpec,
  splitExam,
} from '../../src/shared/exam-compose'
import { parseExam } from '../../src/shared/exam-format'
import type { BankQuestion } from '../../src/shared/bank-exam'

describe('official exam formats', () => {
  it('covers all seven subjects with the 2025 totals', () => {
    const totals = Object.fromEntries(EXAM_FORMATS.map((f) => [f.id, formatMarks(f)]))
    expect(totals).toEqual({
      chemistry: 120,
      biology: 120,
      'methods-1': 40,
      'methods-2': 80,
      'specialist-1': 40,
      'specialist-2': 80,
      'general-1': 40,
      'general-2': 60,
      accounting: 100,
      english: 60,
    })
  })

  it('finds the papers a subject sits by its name', () => {
    expect(formatsForSubject('Mathematical Methods 3/4').map((f) => f.id)).toEqual([
      'methods-1',
      'methods-2',
    ])
    expect(formatsForSubject('Biology').map((f) => f.id)).toEqual(['biology'])
    expect(formatsForSubject('Japanese')).toEqual([])
  })

  it('scales a paper down keeping each section', () => {
    const chem = formatById('chemistry')
    if (!chem) throw new Error('missing')
    expect(scaleSections(chem, 60)).toEqual([
      { letter: 'A', questions: 15, marks: 15 },
      { letter: 'B', questions: 4, marks: 45 },
    ])
  })

  it('gives the same fingerprint for the same choices in any order', () => {
    const chem = formatById('chemistry')
    if (!chem) throw new Error('missing')
    const a = {
      ...defaultSpec(chem),
      topics: ['Fuels', 'Organic chemistry'],
      concepts: ' Galvanic ',
    }
    const b = { ...defaultSpec(chem), topics: ['organic chemistry', 'Fuels'], concepts: 'galvanic' }
    expect(specFingerprint(a)).toBe(specFingerprint(b))
    expect(specFingerprint(a)).toMatch(/^[0-9a-f]{16}$/)
    expect(specFingerprint({ ...a, difficulty: 'harder' })).not.toBe(specFingerprint(a))
  })

  it('round-trips a shared exam through a readable note', () => {
    const spec = defaultSpec(EXAM_FORMATS[0] ?? (null as never))
    const body = writeSharedExam({
      v: 1,
      spec,
      title: 'Practice — “quotes” --> and ü',
      bodyMd: '# T\n\n## Section A\n\n### Question 1\n\nWhat --> is it?',
      solutionsMd: '# T\n\n### Question 1\n\n**A**',
    })
    expect(body).toContain('# Solutions')
    expect(readSharedExam(body)?.title).toBe('Practice — “quotes” --> and ü')
    expect(readSharedExam('just a note')).toBeNull()
  })

  it('tells the AI the sections, headings and areas', () => {
    const general = formatById('general-1')
    if (!general) throw new Error('missing')
    const prompt = specPrompt(general, defaultSpec(general), 0)
    expect(prompt).toContain('40 multiple-choice questions')
    expect(prompt).toContain('"#### <area>"')
    expect(prompt).toContain('Formula Sheet')
  })
})

const bankQ = (id: string, extra: Partial<BankQuestion> = {}): BankQuestion => ({
  id,
  year: 2023,
  paper: 'Exam',
  number: id,
  marks: null,
  stemMd: `Stem ${id}`,
  parts: [],
  topicIds: [],
  qtype: null,
  mc: {},
  sampleMd: null,
  ...extra,
})

describe('composing a paper', () => {
  const chem = formatById('chemistry')
  if (!chem) throw new Error('missing')

  it('places past questions first, then the AI questions, numbered per section', () => {
    const spec = {
      ...defaultSpec(chem),
      sections: [
        { letter: 'A', questions: 3, marks: 3 },
        { letter: 'B', questions: 2, marks: 12 },
      ],
    }
    const pick = pickFromBank({
      format: chem,
      spec,
      questions: [
        bankQ('m1', {
          qtype: 'mc',
          mc: { answer: 'C' },
          stemMd: 'Which?\n\nA. a\nB. b\nC. c\nD. d',
        }),
        bankQ('w1', { marks: 6 }),
      ],
      answers: [],
      attempts: [],
      topicIds: [],
      share: 0.5,
      weakFirst: true,
    })
    expect(pick.questionIds).toEqual(['m1', 'w1'])
    const rest = remainingSpec(chem, spec, pick)
    expect(rest.sections).toEqual([
      { letter: 'A', questions: 2, marks: 2 },
      { letter: 'B', questions: 1, marks: 6 },
    ])

    const aiPaper = splitExam(
      '# X\n\n## Section A - Multiple-choice questions\n\n### Question 1\n\nNew?\n\nA. 1\nB. 2\n\n### Question 2\n\nAgain?\n\n## Section B\n\n### Question 1 (6 marks) [hard]\n\n**a.** Explain. (6 marks)',
    )
    const aiSolutions = splitExam(
      '## Section A\n\n### Question 1\n\n**A**\n\n### Question 2\n\n**B**\n\n## Section B\n\n### Question 1\n\nBecause.',
    )
    const paired = pairSolutions(aiPaper, aiSolutions)
    const exam = composeExam(chem, 'Chem practice', pick, paired)
    const parsed = parseExam(exam.bodyMd)
    expect(parsed.sections.map((s) => s.questions.length)).toEqual([3, 2])
    expect(parsed.sections[1]?.questions.map((q) => q.heading)).toEqual([
      'Question 1',
      'Question 2',
    ])
    expect(parsed.sections[1]?.questions[1]?.difficulty).toBe('hard')
    expect(exam.marks).toBe(15)
    expect(exam.solutionsMd).toContain('_From 2023 Exam, Question m1._')
    expect(exam.solutionsMd).toContain('Because.')
  })

  it('groups General Mathematics questions under their areas in order', () => {
    const general = formatById('general-2')
    if (!general) throw new Error('missing')
    const ai = splitExam(
      '## Questions\n\n#### Matrices\n\n### Question 1 (2 marks)\n\nM\n\n#### Data analysis\n\n### Question 2 (3 marks)\n\nD',
    )
    const exam = composeExam(general, 'GM', { sections: [[]], questionIds: [] }, ai)
    const parsed = parseExam(exam.bodyMd)
    expect(parsed.sections[0]?.questions.map((q) => q.area)).toEqual(['Data analysis', 'Matrices'])
    expect(parsed.sections[0]?.questions.map((q) => q.marks)).toEqual([3, 2])
  })
})
