import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { eventsBetween } from '../../src/main/calendar/events'
import { Database } from '../../src/main/db/database'
import {
  dayBefore,
  describeRecurrence,
  expandEvents,
  splitSeries,
  type Recurrence,
} from '../../src/shared/recurrence'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const at = (y: number, m: number, d: number, h = 0, min = 0): number =>
  new Date(y, m - 1, d, h, min).getTime()
const rule = (r: Partial<Recurrence>): Recurrence => ({
  freq: 'weekly',
  interval: 1,
  byWeekday: [],
  until: null,
  count: null,
  ...r,
})

// Saturday 5 December 2026, 4:30 to 8:30 pm.
const saturday = {
  id: 's',
  startsAt: at(2026, 12, 5, 16, 30),
  endsAt: at(2026, 12, 5, 20, 30),
  recurrence: rule({}),
  exdates: [] as string[],
}

describe('repeating events', () => {
  it('repeat every Saturday at the same time', () => {
    const got = expandEvents([saturday], at(2026, 12, 1), at(2026, 12, 27))
    expect(got.map((o) => o.date)).toEqual(['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26'])
    expect(got.every((o) => new Date(o.startsAt).getHours() === 16)).toBe(true)
    expect((got[1]?.endsAt ?? 0) - (got[1]?.startsAt ?? 0)).toBe(4 * HOUR)
    expect(got[1]?.key).toBe('s@2026-12-12')
    expect(got[1]?.series).toBe('s')
  })

  it('skip excluded dates and stop at the until date', () => {
    const row = { ...saturday, exdates: ['2026-12-12'], recurrence: rule({ until: '2026-12-19' }) }
    const got = expandEvents([row], at(2026, 12, 1), at(2027, 2, 1))
    expect(got.map((o) => o.date)).toEqual(['2026-12-05', '2026-12-19'])
  })

  it('fall on several weekdays, every other week', () => {
    // Monday 7 Dec 2026, Mondays and Wednesdays every two weeks.
    const row = {
      id: 'mw',
      startsAt: at(2026, 12, 7, 9),
      endsAt: at(2026, 12, 7, 10),
      recurrence: rule({ interval: 2, byWeekday: [1, 3] }),
    }
    const got = expandEvents([row], at(2026, 12, 7), at(2027, 1, 1))
    expect(got.map((o) => o.date)).toEqual(['2026-12-07', '2026-12-09', '2026-12-21', '2026-12-23'])
  })

  it('leave one-off events as they are', () => {
    const once = { id: 'o', startsAt: at(2026, 12, 8, 9), endsAt: at(2026, 12, 8, 10) }
    const got = expandEvents([once, saturday], at(2026, 12, 6), at(2026, 12, 13))
    expect(got.map((o) => o.key)).toEqual(['o', 's@2026-12-12'])
  })

  it('split into the old dates and a new series from a date on', () => {
    const { oldPatch, newRecurrence } = splitSeries(saturday, '2026-12-19', at(2026, 12, 20, 10))
    expect(oldPatch.recurrence.until).toBe('2026-12-18')
    expect(newRecurrence.byWeekday).toEqual([0])
    expect(dayBefore('2027-01-01')).toBe('2026-12-31')
  })

  it('describe themselves', () => {
    expect(describeRecurrence(rule({}), saturday.startsAt)).toMatch(/Saturday/)
    expect(describeRecurrence(null, saturday.startsAt)).toBe('Does not repeat')
  })

  it('come out of the database once per occurrence, with links and addresses', () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlas-events-'))
    const db = new Database(join(dir, 'atlas.db'))
    try {
      db.migrate()
      db.insert('calendar_events', {
        title: 'Maths tuition',
        kind: 'lesson',
        source: 'manual',
        startsAt: saturday.startsAt,
        endsAt: saturday.endsAt,
        allDay: false,
        done: false,
        location: '1 Main St',
        url: 'https://zoom.us/j/1',
        recurrence: rule({}),
        exdates: [],
      })
      // A one-off long ago is not read; the series starting long ago still is.
      db.insert('calendar_events', {
        title: 'Old',
        kind: 'event',
        source: 'manual',
        startsAt: at(2026, 1, 1, 9),
        endsAt: at(2026, 1, 1, 10),
        allDay: false,
        done: false,
      })
      const got = eventsBetween(db, at(2027, 1, 1), at(2027, 1, 1) + 14 * DAY)
      expect(got.map((o) => o.date)).toEqual(['2027-01-02', '2027-01-09'])
      expect(got[0]?.url).toBe('https://zoom.us/j/1')
      expect(got[0]?.location).toBe('1 Main St')
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
