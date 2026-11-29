import { describe, expect, it } from 'vitest'
import { parseLearningTasks, stripHtml, summariseBySubject } from '@shared/compass-tasks'

// Synthetic data in the shape Compass returns (no real student data).
const task = (over: Record<string, unknown>) => ({
  id: 1,
  name: 'Outcome 1 SAC',
  subjectName: 'Business Management',
  activityName: '11BUS1',
  categoryId: 5,
  dueDateTimestamp: '2026-03-01T05:00:00Z',
  description: '<p>Write a <b>report</b></p>',
  gradingItems: [
    {
      id: 10,
      name: 'Grade out of 44',
      max: '',
      commentType: null,
      isPrimaryGrade: false,
      measureUniqueId: 'String',
      ordinal: 1,
    },
    {
      id: 11,
      name: 'Performance',
      max: '',
      commentType: null,
      isPrimaryGrade: false,
      measureUniqueId: 'abc',
      ordinal: 2,
    },
    {
      id: 12,
      name: 'Comment (Open)',
      max: '',
      commentType: 1,
      isPrimaryGrade: false,
      measureUniqueId: 'CommentBank',
      ordinal: 4,
    },
    {
      id: 13,
      name: 'SN',
      max: '',
      commentType: null,
      isPrimaryGrade: true,
      measureUniqueId: 'SN',
      ordinal: 3,
    },
  ],
  students: [
    {
      submissionStatus: 3,
      submittedTimestamp: '2026-02-28T01:00:00Z',
      results: [
        { taskGradingItemId: 10, result: '41' },
        { taskGradingItemId: 11, result: 'Outstanding' },
        { taskGradingItemId: 12, result: 'A well put together report.' },
        { taskGradingItemId: 13, result: 'S' },
      ],
      teacherResponses: [{ fileName: 'Assessment Report.pdf', timestamp: '2026-03-05T00:00:00Z' }],
      submissions: [{ fileName: 'My report.pdf', timestamp: '2026-02-28T01:00:00Z' }],
      comments: null,
    },
  ],
  ...over,
})

const data = (tasks: unknown[]) => ({
  '/Services/LearningTasks.svc/GetAllLearningTasksByUserId': {
    d: { data: tasks, total: tasks.length },
  },
  '/Services/LearningTasks.svc/GetAllTaskCategories': {
    d: [
      { categoryId: 5, categoryName: 'Assessment', categoryColour: '#F17056' },
      { categoryId: 2, categoryName: 'Homework', categoryColour: '#354C8F' },
    ],
  },
})

describe('compass learning tasks', () => {
  it('joins results to their grading items like the Feedback tab', () => {
    const [t] = parseLearningTasks(data([task({})]))
    expect(t?.grades.map((g) => [g.label, g.value])).toEqual([
      ['Grade out of 44', '41'],
      ['Performance', 'Outstanding'],
      ['SN', 'S'],
    ])
    expect(t?.comments).toEqual(['A well put together report.'])
    expect(t?.percent).toBeCloseTo((41 / 44) * 100)
    expect(t?.headline).toBe('S')
    expect(t?.category).toBe('Assessment')
    expect(t?.status).toBe('on-time')
    expect(t?.teacherFiles[0]?.name).toBe('Assessment Report.pdf')
    expect(t?.submissions[0]?.name).toBe('My report.pdf')
    expect(t?.description).toBe('Write a report')
  })

  it('reads percentages and fractions, and leaves words alone', () => {
    const tasks = parseLearningTasks(
      data([
        task({
          id: 2,
          gradingItems: [
            { id: 1, name: 'Percentage', measureUniqueId: 'Percentage', commentType: null },
          ],
          students: [{ submissionStatus: 1, results: [{ taskGradingItemId: 1, result: '13' }] }],
        }),
        task({
          id: 3,
          gradingItems: [
            { id: 1, name: 'Open Grade', measureUniqueId: 'String', commentType: null },
          ],
          students: [{ submissionStatus: 2, results: [{ taskGradingItemId: 1, result: '18/24' }] }],
        }),
        task({
          id: 4,
          gradingItems: [{ id: 1, name: 'Grade', measureUniqueId: 'String', commentType: null }],
          students: [{ submissionStatus: 4, results: [{ taskGradingItemId: 1, result: 'A+' }] }],
        }),
      ]),
    )
    const byId = new Map(tasks.map((t) => [t.id, t]))
    expect(byId.get(2)?.percent).toBe(13)
    expect(byId.get(2)?.status).toBe('pending')
    expect(byId.get(3)?.percent).toBe(75)
    expect(byId.get(3)?.status).toBe('overdue')
    expect(byId.get(4)?.percent).toBeNull()
    expect(byId.get(4)?.headline).toBe('A+')
    expect(byId.get(4)?.status).toBe('late')
  })

  it('uses the total, not a part mark, as the headline number', () => {
    const items = [
      { id: 1, name: 'Theory marks out of 8', commentType: null, ordinal: 1 },
      { id: 2, name: 'Practical marks out of 22', commentType: null, ordinal: 2 },
      { id: 3, name: 'Total marks out of 30', commentType: null, ordinal: 3 },
    ]
    const results = [
      { taskGradingItemId: 1, result: '6' },
      { taskGradingItemId: 2, result: '20' },
      { taskGradingItemId: 3, result: '27' },
    ]
    const [t] = parseLearningTasks(
      data([task({ gradingItems: items, students: [{ submissionStatus: 3, results }] })]),
    )
    expect(t?.percent).toBe(90)
    const [u] = parseLearningTasks(
      data([
        task({
          gradingItems: items.slice(0, 2),
          students: [{ submissionStatus: 3, results: results.slice(0, 2) }],
        }),
      ]),
    )
    expect(u?.percent).toBeCloseTo((20 / 22) * 100)
  })

  it('copes with tasks that have no results yet', () => {
    const [t] = parseLearningTasks(
      data([task({ students: [{ submissionStatus: 1, results: [] }] })]),
    )
    expect(t?.hasResults).toBe(false)
    expect(t?.grades).toEqual([])
    expect(parseLearningTasks({})).toEqual([])
  })

  it('summarises by subject', () => {
    const tasks = parseLearningTasks(
      data([
        task({ id: 1 }),
        task({ id: 2, categoryId: 2, students: [{ submissionStatus: 2, results: [] }] }),
      ]),
    )
    const [s] = summariseBySubject(tasks)
    expect(s?.tasks).toBe(2)
    expect(s?.graded).toBe(1)
    expect(s?.outstanding).toBe(1)
    expect(s?.assessmentAverage).toBeCloseTo((41 / 44) * 100)
  })

  it('strips Compass HTML', () => {
    expect(stripHtml('<ul><li>One</li><li>Two&nbsp;&amp; three</li></ul>')).toBe(
      '• One\n• Two & three',
    )
  })
})

describe('compass subject names', () => {
  it('shortens Compass subject names', async () => {
    const { shortSubject } = await import('@shared/compass-tasks')
    expect(shortSubject('11CHE VCE Chemistry Units 1 and 2')).toBe('Chemistry 1&2')
    expect(shortSubject('12BIO VCE Biology Units 3 and 4')).toBe('Biology 3&4')
    expect(shortSubject('Year 10 Science')).toBe('Year 10 Science')
  })
})

describe('compass text tidying', () => {
  it('decodes entities and joins lone bullets to their text', async () => {
    const { tidyText, stripHtml } = await import('@shared/compass-tasks')
    expect(tidyText('Exercises 3.1&ndash;3.2 &amp; &#8220;more&#8221;')).toBe(
      'Exercises 3.1–3.2 & “more”',
    )
    expect(tidyText('Today:\n •\n Work through 3.4\n•\nSection 3')).toBe(
      'Today:\n• Work through 3.4\n• Section 3',
    )
    expect(stripHtml('<ul><li><p>One</p></li></ul>')).toBe('• One')
  })
})
