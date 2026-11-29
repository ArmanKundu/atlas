import { describe, expect, it } from 'vitest'
import type { CompassTask } from '@shared/compass-tasks'
import { improvementTip, lessonEvents, schoolAlerts } from '@shared/school-alerts'

// Synthetic data only.
const now = new Date(2026, 11, 1, 7, 0).getTime()
const lesson = {
  id: 'l1',
  activityId: '1',
  className: '12CHE1',
  subject: 'VCE Chemistry Units 3 and 4',
  start: new Date(2026, 11, 1, 9, 10).toISOString(),
  end: null,
  room: 'S12',
  teacher: 'Ms T',
  plan: { fileAssetId: 'fa1', wikiNodeId: 1, name: 'LP' },
  planText: 'Today we cover buffers. Bring your data book.',
}
const task = (over: Partial<CompassTask>): CompassTask => ({
  id: 7,
  name: 'Equilibrium SAC',
  subject: '12CHE VCE Chemistry Units 3 and 4',
  className: '12CHE1',
  category: 'Assessment',
  categoryColour: null,
  due: null,
  submitted: null,
  status: 'on-time',
  description: '',
  grades: [{ label: 'Total out of 50', value: '43', primary: false, outOf: 50, percent: 86 }],
  comments: ['Watch significant figures. Otherwise great.'],
  teacherFiles: [],
  submissions: [],
  attachments: [],
  percent: 86,
  headline: '43',
  hasResults: true,
  ...over,
})

describe('school alerts', () => {
  it('stays quiet on the first sync, then announces only new things', () => {
    const first = schoolAlerts({ seen: null, tasks: [task({})], lessons: [lesson], now })
    expect(first.alerts).toEqual([])
    const next = schoolAlerts({
      seen: first.seen,
      tasks: [task({}), task({ id: 8, name: 'Prac report' })],
      lessons: [lesson],
      now,
    })
    expect(next.alerts.map((a) => a.title)).toEqual(['Result released: Prac report'])
    expect(next.alerts[0]?.body).toContain('43/50. Teacher: Watch significant figures.')
  })

  it('announces a newly posted lesson plan', () => {
    const { alerts } = schoolAlerts({ seen: [], tasks: [], lessons: [lesson], now })
    expect(alerts[0]?.title).toBe('Lesson plan posted: Chemistry 3&4')
    expect(alerts[0]?.body).toContain('Today we cover buffers.')
  })

  it('gives a tip even without a comment', () => {
    expect(improvementTip(task({ comments: [], percent: 50 }))).toMatch(/catch-up/)
  })

  it('turns lessons into 10-minute reminders', () => {
    const [e] = lessonEvents([lesson], now, now + 86_400_000)
    expect(e?.title).toBe('Chemistry 3&4 in S12')
    expect(e?.kind).toBe('lesson')
  })
})
