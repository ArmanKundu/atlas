/**
 * Study log maths for the Timer page: totals per day and subject, ranges with the previous period,
 * the day's timeline, and D-day countdowns. Pure: no Electron, no DB.
 */

export interface LogSession {
  id: string
  subjectId: string | null
  startedAt: number
  seconds: number
}

export type LogRange = 'day' | 'week' | 'month'

const DAY = 86_400_000

export function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Monday 00:00 of the week holding `ms`. */
export function startOfWeek(ms: number): number {
  const d = new Date(startOfDay(ms))
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

export function startOfMonth(ms: number): number {
  const d = new Date(startOfDay(ms))
  d.setDate(1)
  return d.getTime()
}

/** The period `[from, to)` holding `now`, and the one just before it. */
export function rangeBounds(
  range: LogRange,
  now: number,
): { from: number; to: number; prevFrom: number; prevTo: number } {
  if (range === 'day') {
    const from = startOfDay(now)
    return { from, to: from + DAY, prevFrom: from - DAY, prevTo: from }
  }
  if (range === 'week') {
    const from = startOfWeek(now)
    const to = new Date(from)
    to.setDate(to.getDate() + 7)
    const prev = new Date(from)
    prev.setDate(prev.getDate() - 7)
    return { from, to: to.getTime(), prevFrom: prev.getTime(), prevTo: from }
  }
  const from = startOfMonth(now)
  const to = new Date(from)
  to.setMonth(to.getMonth() + 1)
  const prev = new Date(from)
  prev.setMonth(prev.getMonth() - 1)
  return { from, to: to.getTime(), prevFrom: prev.getTime(), prevTo: from }
}

export function totalIn(sessions: readonly LogSession[], from: number, to: number): number {
  let sum = 0
  for (const s of sessions) if (s.startedAt >= from && s.startedAt < to) sum += s.seconds
  return sum
}

export function bySubject(
  sessions: readonly LogSession[],
  from: number,
  to: number,
): { subjectId: string | null; seconds: number }[] {
  const map = new Map<string | null, number>()
  for (const s of sessions)
    if (s.startedAt >= from && s.startedAt < to)
      map.set(s.subjectId, (map.get(s.subjectId) ?? 0) + s.seconds)
  return [...map.entries()]
    .map(([subjectId, seconds]) => ({ subjectId, seconds }))
    .sort((a, b) => b.seconds - a.seconds)
}

/** Seconds per day across a range, oldest first (one entry per day). */
export function dailyTotals(
  sessions: readonly LogSession[],
  from: number,
  to: number,
): { start: number; seconds: number }[] {
  const out: { start: number; seconds: number }[] = []
  const cursor = new Date(from)
  while (cursor.getTime() < to) {
    const start = cursor.getTime()
    const next = new Date(cursor)
    next.setDate(next.getDate() + 1)
    out.push({ start, seconds: totalIn(sessions, start, next.getTime()) })
    cursor.setTime(next.getTime())
  }
  return out
}

/** Change against the previous period, as a signed percentage (null when there was nothing). */
export function changePercent(current: number, previous: number): number | null {
  if (previous <= 0) return null
  return Math.round(((current - previous) / previous) * 100)
}

export interface TimelineBlock {
  id: string
  subjectId: string | null
  /** 0..1 across the day. */
  left: number
  width: number
  seconds: number
}

/** The day's sessions as blocks along a 24 hour strip. Blocks never run past midnight. */
export function timelineBlocks(sessions: readonly LogSession[], dayStart: number): TimelineBlock[] {
  const out: TimelineBlock[] = []
  for (const s of sessions) {
    if (s.startedAt < dayStart || s.startedAt >= dayStart + DAY) continue
    const left = (s.startedAt - dayStart) / DAY
    const width = Math.min(s.seconds * 1000, dayStart + DAY - s.startedAt) / DAY
    out.push({
      id: s.id,
      subjectId: s.subjectId,
      left,
      width: Math.max(width, 0.004),
      seconds: s.seconds,
    })
  }
  return out.sort((a, b) => a.left - b.left)
}

export interface DDay {
  label: string
  date: number
  days: number
}

/** Whole days from today to `date` (0 = today, negative = past). */
export function daysTo(date: number, now: number): number {
  return Math.round((startOfDay(date) - startOfDay(now)) / DAY)
}

/** The nearest upcoming dates first; past dates are dropped. */
export function upcomingDDays(
  items: readonly { label: string; date: number }[],
  now: number,
  limit = 4,
): DDay[] {
  return items
    .map((i) => ({ ...i, days: daysTo(i.date, now) }))
    .filter((i) => i.days >= 0)
    .sort((a, b) => a.days - b.days)
    .slice(0, limit)
}

export function dDayLabel(days: number): string {
  return days === 0 ? 'D-day' : `D-${days}`
}
