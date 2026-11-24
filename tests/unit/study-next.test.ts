import { describe, expect, it } from 'vitest'
import { studyNext, type StudyNextInput } from '../../src/shared/study-next'

const DAY = 86_400_000
const base: StudyNextInput = {
  now: 0,
  dueCards: 0,
  dueMistakes: 0,
  subjects: [],
  weekBySubject: {},
  events: [],
}

describe('study next', () => {
  it('is empty with nothing to do', () => {
    expect(studyNext(base)).toEqual([])
  })

  it('puts a SAC tomorrow above due flashcards', () => {
    const items = studyNext({
      ...base,
      dueCards: 30,
      events: [{ title: 'Chem SAC', kind: 'sac', startsAt: DAY, subjectId: 'c' }],
    })
    expect(items.map((i) => i.id)).toEqual(['event-Chem SAC-86400000', 'cards'])
    expect(items[0]?.reason).toBe('Tomorrow.')
  })

  it('ignores lessons and events more than two weeks away', () => {
    const items = studyNext({
      ...base,
      events: [
        { title: 'Lesson', kind: 'lesson', startsAt: DAY, subjectId: null },
        { title: 'Far exam', kind: 'exam', startsAt: 20 * DAY, subjectId: null },
      ],
    })
    expect(items).toEqual([])
  })

  it('ranks the subject with the nearer exam and less study first', () => {
    const items = studyNext({
      ...base,
      subjects: [
        { id: 'm', name: 'Methods', examDates: [{ label: 'Exam 1', date: 30 * DAY }] },
        { id: 'e', name: 'English', examDates: [{ label: 'Exam', date: 10 * DAY }] },
        { id: 'b', name: 'Biology', examDates: [] },
      ],
      weekBySubject: { m: 3600, e: 7200, b: 0 },
    })
    expect(items.map((i) => i.id)).toEqual(['subject-e', 'subject-m', 'subject-b'])
    expect(items[0]?.reason).toBe('Exam in 10 days · 2 h this week')
    expect(items[2]?.title).toBe('Catch up on Biology')
  })

  it('keeps to the limit', () => {
    const items = studyNext({ ...base, dueCards: 5, dueMistakes: 2 }, 1)
    expect(items.map((i) => i.id)).toEqual(['mistakes'])
  })
})
