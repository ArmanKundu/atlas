import { describe, expect, it } from 'vitest'
import { occurrences, type WeeklyClass } from '../../src/shared/weekly'

const base: WeeklyClass = {
  id: 'mm',
  title: 'Methods tutoring',
  subjectId: null,
  weekday: 0,
  start: '15:00',
  end: '17:00',
  from: '2026-11-09',
  until: '2026-12-14',
  location: null,
}

describe('weekly classes', () => {
  it('lists each Sunday between the dates', () => {
    const list = occurrences(base)
    expect(list.map((o) => o.externalId)).toEqual([
      'weekly:mm:2026-11-15',
      'weekly:mm:2026-11-22',
      'weekly:mm:2026-11-29',
      'weekly:mm:2026-12-06',
      'weekly:mm:2026-12-13',
    ])
    expect(list[0]?.startsAt).toBe(new Date(2026, 10, 15, 15, 0).getTime())
    expect(list[0]?.endsAt).toBe(new Date(2026, 10, 15, 17, 0).getTime())
  })

  it('includes the first day when it matches', () => {
    expect(occurrences({ ...base, weekday: 1 })[0]?.externalId).toBe('weekly:mm:2026-11-09')
  })

  it('rejects bad times and dates', () => {
    expect(occurrences({ ...base, end: '14:00' })).toEqual([])
    expect(occurrences({ ...base, from: 'soon' })).toEqual([])
  })
})
