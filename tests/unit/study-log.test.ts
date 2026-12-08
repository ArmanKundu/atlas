import { describe, expect, it } from 'vitest'
import {
  bySubject,
  changePercent,
  dDayLabel,
  dailyTotals,
  rangeBounds,
  startOfWeek,
  timelineBlocks,
  totalIn,
  upcomingDDays,
} from '@shared/study-log'

const NOW = new Date(2026, 11, 9, 15, 0).getTime() // Wednesday 9 Dec 2026
const at = (d: number, h: number): number => new Date(2026, 11, d, h).getTime()
const sessions = [
  { id: 'a', subjectId: 'm', startedAt: at(9, 9), seconds: 3600 },
  { id: 'b', subjectId: 'p', startedAt: at(9, 13), seconds: 1800 },
  { id: 'c', subjectId: 'm', startedAt: at(8, 20), seconds: 600 },
  { id: 'd', subjectId: 'm', startedAt: at(1, 10), seconds: 7200 },
]

describe('study log', () => {
  it('weeks start on Monday', () => {
    expect(new Date(startOfWeek(NOW)).getDate()).toBe(7)
  })
  it('totals a day and compares with yesterday', () => {
    const r = rangeBounds('day', NOW)
    expect(totalIn(sessions, r.from, r.to)).toBe(5400)
    expect(totalIn(sessions, r.prevFrom, r.prevTo)).toBe(600)
    expect(changePercent(5400, 600)).toBe(800)
    expect(changePercent(5, 0)).toBeNull()
  })
  it('groups by subject, biggest first', () => {
    const r = rangeBounds('week', NOW)
    expect(bySubject(sessions, r.from, r.to)[0]).toEqual({ subjectId: 'm', seconds: 4200 })
  })
  it('month bounds cover the whole month', () => {
    const r = rangeBounds('month', NOW)
    expect(totalIn(sessions, r.from, r.to)).toBe(3600 + 1800 + 600 + 7200)
    expect(dailyTotals(sessions, r.from, r.to)).toHaveLength(31)
  })
  it('timeline blocks sit along the day', () => {
    const blocks = timelineBlocks(sessions, rangeBounds('day', NOW).from)
    expect(blocks.map((b) => b.id)).toEqual(['a', 'b'])
    expect(blocks[0]?.left ?? -1).toBeCloseTo(9 / 24)
    expect(blocks[0]?.width ?? -1).toBeCloseTo(1 / 24)
  })
  it('D-days drop the past and sort', () => {
    const list = upcomingDDays(
      [
        { label: 'Past', date: at(1, 9) },
        { label: 'Far', date: at(20, 9) },
        { label: 'Today', date: at(9, 9) },
      ],
      NOW,
    )
    expect(list.map((d) => d.label)).toEqual(['Today', 'Far'])
    expect(dDayLabel(0)).toBe('D-day')
    expect(dDayLabel(11)).toBe('D-11')
  })
})
