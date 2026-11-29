import { describe, expect, it } from 'vitest'
import { refreshBody } from '@shared/compass-requests'

const now = Date.parse('2026-12-01T03:00:00Z')

describe('compass request refresh', () => {
  it('moves a recorded calendar range to around today', () => {
    const body = JSON.stringify({
      userId: 1,
      startDate: '2026-11-29',
      endDate: '2026-11-29',
      limit: 25,
    })
    const out = JSON.parse(
      refreshBody('/Services/Calendar.svc/GetCalendarEventsByUser', body, now) ?? '',
    )
    expect(out.startDate).toBe('2026-11-24')
    expect(out.endDate).toBe('2027-01-26')
    expect(out.limit).toBe(2000)
    expect(out.userId).toBe(1)
  })

  it('asks for every learning task', () => {
    const body = JSON.stringify({ userId: 1, page: 3, start: 200, limit: 100 })
    const out = JSON.parse(
      refreshBody('/Services/LearningTasks.svc/GetAllLearningTasksByUserId', body, now) ?? '',
    )
    expect(out).toMatchObject({ page: 1, start: 0, limit: 2000 })
  })

  it('leaves other bodies alone', () => {
    expect(refreshBody('/Services/Activity.svc/GetMyToolbarClasses', '{}', now)).toBe('{}')
    expect(refreshBody('/x', null, now)).toBeNull()
    expect(refreshBody('/x', 'not json', now)).toBe('not json')
  })
})
