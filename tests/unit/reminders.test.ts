import { describe, expect, it } from 'vitest'
import { dueReminders, remindersFor, type ReminderEvent } from '../../src/shared/reminders'

const MIN = 60_000
const event = (extra: Partial<ReminderEvent> = {}): ReminderEvent => ({
  id: 'e',
  title: 'Study: Chemistry',
  kind: 'study_block',
  startsAt: 1_000 * MIN,
  allDay: false,
  done: false,
  ...extra,
})

describe('reminders', () => {
  it('reminds ten minutes before a study block', () => {
    const [r] = remindersFor(event())
    expect(r?.at).toBe(990 * MIN)
    expect(remindersFor(event())).toHaveLength(1)
  })

  it('reminds the day before and an hour before a SAC', () => {
    const rs = remindersFor(event({ kind: 'sac', startsAt: 3000 * MIN }))
    expect(rs.map((r) => r.at)).toEqual([(3000 - 1440) * MIN, 2940 * MIN])
    expect(rs[0]?.body).toMatch(/^SAC tomorrow/)
  })

  it('skips all-day and finished events', () => {
    expect(remindersFor(event({ allDay: true }))).toEqual([])
    expect(remindersFor(event({ done: true }))).toEqual([])
  })

  it('only returns reminders since the last check', () => {
    const events = [event({ id: 'a' }), event({ id: 'b', startsAt: 2000 * MIN })]
    expect(dueReminders(events, 980 * MIN, 995 * MIN).map((r) => r.eventId)).toEqual(['a'])
    expect(dueReminders(events, 995 * MIN, 1500 * MIN)).toEqual([])
  })

  it('gives a class with a link or address half an hour of notice and the link', () => {
    const rs = remindersFor(
      event({ kind: 'lesson', url: 'https://zoom.us/j/1', location: '1 Main St' }),
    )
    expect(rs.map((r) => r.at)).toEqual([970 * MIN, 990 * MIN])
    expect(rs[0]?.url).toBe('https://zoom.us/j/1')
    expect(rs[0]?.body).toMatch(/Online link ready · At 1 Main St/)
    expect(remindersFor(event({ kind: 'lesson' }))[0]?.url).toBeNull()
  })
})
