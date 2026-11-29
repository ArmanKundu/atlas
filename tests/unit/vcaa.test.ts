import { describe, expect, it } from 'vitest'
import { classifyFile, pairPapers, subjectKeyFor } from '@shared/papers'
import { VCAA_SUBJECTS, officialFileName, officialYears, type OfficialDoc } from '@shared/vcaa'

const doc = (over: Partial<OfficialDoc>): OfficialDoc => ({
  id: Math.random().toString(36).slice(2),
  subject: 'mathematical-methods',
  kind: 'exam',
  year: 2024,
  sitting: 'main',
  examNo: 1,
  title: '2024 VCE Mathematical Methods 1 examination',
  hasPdf: true,
  added: false,
  ...over,
})

describe('officialFileName', () => {
  it('names exams and reports so they classify back to the same paper', () => {
    for (const [key, subject] of Object.entries(VCAA_SUBJECTS)) {
      const maths = key === 'methods' || key === 'specialist' || key === 'general'
      const examNo = maths ? 2 : null
      const exam = classifyFile(officialFileName(doc({ subject, examNo, kind: 'exam' })))
      const report = classifyFile(officialFileName(doc({ subject, examNo, kind: 'report' })))
      expect(exam).toMatchObject({ role: 'paper', year: 2024, subjectKey: key })
      expect(report).toMatchObject({ role: 'report', year: 2024, subjectKey: key })
      expect(exam?.exam).toBe(maths ? '2' : null)
    }
  })

  it('keeps NHT papers and assessment guides apart', () => {
    expect(officialFileName(doc({ sitting: 'nht' }))).toBe('2024mathmethods1-nht-exam.pdf')
    expect(
      officialFileName(doc({ kind: 'report', title: '2024 Methods exam 1 assessment guide' })),
    ).toBe('2024mathmethods1-report-guide.pdf')
    expect(classifyFile('2024mathmethods1-nht-exam.pdf')?.sitting).toBe('nht')
  })

  it('pairs a paper with its report rather than the assessment guide', () => {
    const names = [
      '2024mathmethods1-exam.pdf',
      '2024mathmethods1-report-guide.pdf',
      '2024mathmethods1-report.pdf',
    ]
    const [pair] = pairPapers(names.map((name, i) => ({ id: String(i), name, subjectId: null })))
    expect(pair?.report?.name).toBe('2024mathmethods1-report.pdf')
  })

  it('keeps the title for other documents', () => {
    expect(
      officialFileName(
        doc({ kind: 'study_design', year: null, title: 'VCE Biology Study Design' }),
      ),
    ).toBe('VCE Biology Study Design.pdf')
  })
})

describe('General Mathematics', () => {
  it('is recognised as its own subject', () => {
    expect(subjectKeyFor('General Mathematics')).toBe('general')
    expect(classifyFile('2023generalmaths2-report.pdf')).toMatchObject({
      role: 'report',
      exam: '2',
      subjectKey: 'general',
    })
  })
})

describe('officialYears', () => {
  it('groups exams and reports by year and sitting, newest first', () => {
    const years = officialYears([
      doc({ year: 2023 }),
      doc({ year: 2024, examNo: 2 }),
      doc({ year: 2024, examNo: 1, kind: 'report' }),
      doc({ year: 2024, examNo: 1 }),
      doc({ kind: 'study_design', year: null }),
    ])
    expect(years.map((y) => y.year)).toEqual([2024, 2023])
    expect(years[0]?.exams.map((d) => d.examNo)).toEqual([1, 2])
    expect(years[0]?.reports).toHaveLength(1)
  })
})
