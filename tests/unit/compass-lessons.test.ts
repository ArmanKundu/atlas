import { describe, expect, it } from 'vitest'
import {
  classIdsFrom,
  parseLessons,
  planUrl,
  schoolBriefing,
  templateFrom,
} from '@shared/compass-lessons'
import type { CompassTask } from '@shared/compass-tasks'

// Synthetic data shaped like Compass (no real student data). Times are local so "today" is stable.
const now = new Date(2026, 11, 1, 7, 30).getTime()
const at = (dayOffset: number, h: number, m = 0): string =>
  new Date(2026, 11, 1 + dayOffset, h, m).toISOString()

const instance = (id: string, start: string, plan: string | null) => ({
  id,
  ActivityId: '500',
  ActivityDisplayName: '12CHE1',
  SubjectName: 'VCE Chemistry Units 3 and 4',
  st: start,
  fn: start,
  l: 'S12',
  ManagerTextReadable: 'Ms Teacher',
  lp: { fileAssetId: plan, wnid: plan ? 77 : null, name: plan ? 'LP: today' : null },
})

const task = (over: Partial<CompassTask>): CompassTask => ({
  id: 1,
  name: 'Task',
  subject: '12CHE VCE Chemistry Units 3 and 4',
  className: '12CHE1',
  category: 'Homework',
  categoryColour: null,
  due: null,
  submitted: null,
  status: 'pending',
  description: '',
  grades: [],
  comments: [],
  teacherFiles: [],
  submissions: [],
  attachments: [],
  percent: null,
  headline: null,
  hasResults: false,
  ...over,
})

describe('compass lessons', () => {
  it('finds class ids in the toolbar list', () => {
    const toolbar = {
      d: [
        { name: 'Chem', url: '/Organise/Activities/Activity.aspx#activity/500' },
        { name: 'Chem again', url: '/Organise/Activities/Activity.aspx#activity/500' },
        { name: 'Maths', url: '/Organise/Activities/Activity.aspx#activity/501' },
        { name: 'Odd', url: '/elsewhere' },
      ],
    }
    expect(classIdsFrom(toolbar)).toEqual(['500', '501'])
    expect(classIdsFrom(null)).toEqual([])
  })

  it('keeps lessons near today, with their plan', () => {
    const answer = {
      d: {
        Instances: [
          instance('a', at(0, 9, 10), 'guid-1'),
          instance('b', at(-60, 9), null),
          instance('c', at(1, 11), null),
        ],
      },
    }
    const lessons = parseLessons(answer, now)
    expect(lessons.map((l) => l.id)).toEqual(['a', 'c'])
    expect(lessons[0]?.plan).toEqual({ fileAssetId: 'guid-1', wikiNodeId: 77, name: 'LP: today' })
    expect(lessons[0]?.room).toBe('S12')
  })

  it('builds and learns lesson-plan URLs', () => {
    const plan = { fileAssetId: 'abc-123', wikiNodeId: 77, name: 'LP' }
    expect(planUrl('/x?id={fa}&nodeId={wnid}', plan)).toBe('/x?id=abc-123&nodeId=77')
    expect(templateFrom('/Services/F.svc/Get?id=abc-123&nodeId=77', plan)).toBe(
      '/Services/F.svc/Get?id={fa}&nodeId={wnid}',
    )
    expect(templateFrom('/Services/Other', plan)).toBeNull()
  })

  it('briefs the assistant on today, what is due and recent feedback', () => {
    const lessons = parseLessons(
      { d: { Instances: [instance('a', at(0, 9, 10), 'guid-1'), instance('c', at(1, 11), null)] } },
      now,
    )
    const text = schoolBriefing({
      now,
      lessons,
      plans: { 'guid-1': 'Today: Le Chatelier practice questions 4.2' },
      events: [{ title: 'Methods tutoring', start: at(0, 15), kind: 'lesson' }],
      syncedAt: now,
      tasks: [
        task({ id: 1, name: 'Chapter 6 questions', due: at(0, 16) }),
        task({ id: 2, name: 'Old worksheet', due: at(-3, 16), status: 'overdue' }),
        task({
          id: 3,
          name: 'Equilibrium SAC',
          category: 'Assessment',
          due: at(-5, 9),
          status: 'on-time',
          hasResults: true,
          grades: [
            { label: 'Grade out of 50', value: '43', primary: false, outOf: 50, percent: 86 },
          ],
          comments: ['Watch significant figures.'],
        }),
      ],
    })
    expect(text).toContain('Today (')
    expect(text).toContain('Chemistry 3&4 (S12, Ms Teacher)')
    expect(text).toContain('Lesson plan: Today: Le Chatelier practice questions 4.2')
    expect(text).toContain('Methods tutoring')
    expect(text).toContain('Tomorrow (')
    expect(text).toContain('Chapter 6 questions (Chemistry 3&4, Homework, not submitted)')
    expect(text).toContain('Overdue, not submitted:\n- Old worksheet')
    expect(text).toContain('Grade out of 50: 43/50')
    expect(text).toContain('Teacher: "Watch significant figures."')
  })

  it('says nothing when nothing is synced', () => {
    expect(
      schoolBriefing({ now, lessons: [], tasks: [], plans: {}, events: [], syncedAt: null }),
    ).toBe('')
  })
})
