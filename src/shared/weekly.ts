/**
 * Weekly classes: something on the same day and time each week between two dates, such as
 * tutoring or a Wednesday catch-up class. Each one is turned into real calendar events, so the
 * Planner, Today, reminders and "Plan my week" all see it without knowing about repeats.
 */

export interface WeeklyClass {
  id: string
  title: string
  subjectId: string | null
  /** 0 Sunday to 6 Saturday. */
  weekday: number
  /** "HH:MM", 24-hour. */
  start: string
  end: string
  /** First and last dates the class can fall on, "YYYY-MM-DD", inclusive. */
  from: string
  until: string
  location: string | null
}

export interface Occurrence {
  externalId: string
  startsAt: number
  endsAt: number
}

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

/** Marks events made from a weekly class: "weekly:<class id>:<date>". */
export const weeklyPrefix = (id: string): string => `weekly:${id}:`

function at(date: Date, hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  const d = new Date(date)
  d.setHours(h, m, 0, 0)
  return d.getTime()
}

function parseDay(ymd: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd)
  if (!match) return null
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

const ymd = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Every date the class falls on, at most 60 weeks. */
export function occurrences(c: WeeklyClass): Occurrence[] {
  const first = parseDay(c.from)
  const last = parseDay(c.until)
  if (!first || !last || c.end <= c.start) return []
  const day = new Date(first)
  day.setDate(day.getDate() + ((c.weekday - day.getDay() + 7) % 7))
  const out: Occurrence[] = []
  while (day <= last && out.length < 60) {
    out.push({
      externalId: `${weeklyPrefix(c.id)}${ymd(day)}`,
      startsAt: at(day, c.start),
      endsAt: at(day, c.end),
    })
    day.setDate(day.getDate() + 7)
  }
  return out
}

export function describeWeekly(c: WeeklyClass): string {
  const fmt = (s: string): string => {
    const d = parseDay(s)
    return d
      ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      : s
  }
  return `${WEEKDAYS[c.weekday]}s ${c.start}–${c.end}, ${fmt(c.from)} to ${fmt(c.until)}`
}
