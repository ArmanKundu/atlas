import { z } from 'zod'

/**
 * Repeating planner events (D-075). A repeating event is ONE row with a rule; its occurrences are
 * worked out when something reads the calendar, so a weekly class never fills the database with a
 * row per week and never runs out.
 *
 * - `recurrence`: how it repeats (daily, weekly on some weekdays, monthly), every `interval`
 *   periods, until a date or for a number of times, or forever.
 * - `exdates`: dates ("YYYY-MM-DD", local) skipped: a cancelled week, or one moved elsewhere.
 * - A changed occurrence is its own row with `seriesId` and `originalDate`; the series skips that
 *   date (it is added to `exdates`), as iCalendar does with RECURRENCE-ID.
 * - "From this date on" ends the series the day before and starts a new one (`splitSeries`).
 */

export const WEEKDAY_CODES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
export type WeekdayCode = (typeof WEEKDAY_CODES)[number]

const ymdString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const RecurrenceSchema = z.object({
  freq: z.enum(['daily', 'weekly', 'monthly']),
  /** Every `interval` days, weeks or months. */
  interval: z.number().int().min(1).max(52).default(1),
  /** Weekly only: the weekdays (0 Sunday to 6 Saturday). Empty means the start's weekday. */
  byWeekday: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  /** Last date it can fall on, inclusive. Null with no count: it never ends. */
  until: ymdString.nullable().default(null),
  /** How many times in all (skipped dates included, as in iCalendar). */
  count: z.number().int().min(1).max(1000).nullable().default(null),
})
export type Recurrence = z.infer<typeof RecurrenceSchema>
export type RecurrenceInput = z.input<typeof RecurrenceSchema>

/** The fields of a calendar event that recurrence needs. */
export interface RecurringRow {
  id: string
  startsAt: number
  endsAt: number
  recurrence?: Recurrence | null
  exdates?: string[]
  seriesId?: string | null
  originalDate?: string | null
}

/** One time an event happens. Repeats carry their series id and date. */
export type Occurrence<T extends RecurringRow> = T & {
  /** The row's id for a one-off; "<series id>@<date>" for a repeat. */
  key: string
  /** Set on occurrences of a repeating event: the series row's id. */
  series: string | null
  /** Local date of this occurrence ("YYYY-MM-DD"). */
  date: string
}

const DAY = 86_400_000
/** No series makes more than this many occurrences in one read. */
const MAX_OCCURRENCES = 1500

export const ymd = (d: Date | number): string => {
  const x = typeof d === 'number' ? new Date(d) : d
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/** "YYYY-MM-DD" to local midnight, or null. */
export function parseYmd(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

/** The same wall-clock time as `time`, on `day`'s date (DST-safe). */
function onDay(day: Date, time: number): number {
  const t = new Date(time)
  const d = new Date(day)
  d.setHours(t.getHours(), t.getMinutes(), t.getSeconds(), t.getMilliseconds())
  return d.getTime()
}

function startOfDay(time: number): Date {
  const d = new Date(time)
  d.setHours(0, 0, 0, 0)
  return d
}

/** Monday of the week containing `d` (Australian weeks start on Monday). */
function mondayOf(d: Date): Date {
  const m = new Date(d)
  m.setHours(0, 0, 0, 0)
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7))
  return m
}

function weeksBetween(a: Date, b: Date): number {
  return Math.round((mondayOf(b).getTime() - mondayOf(a).getTime()) / (7 * DAY))
}

export function isRepeating(row: Pick<RecurringRow, 'recurrence'>): boolean {
  return !!row.recurrence && typeof row.recurrence === 'object' && 'freq' in row.recurrence
}

/** Whether `day` (local midnight) matches the rule, ignoring until/count. */
function matches(rule: Recurrence, first: Date, day: Date): boolean {
  if (day < first) return false
  if (rule.freq === 'daily') {
    const days = Math.round((day.getTime() - first.getTime()) / DAY)
    return days % rule.interval === 0
  }
  if (rule.freq === 'weekly') {
    const days = rule.byWeekday.length ? rule.byWeekday : [first.getDay()]
    return days.includes(day.getDay()) && weeksBetween(first, day) % rule.interval === 0
  }
  return day.getDate() === first.getDate()
}

/**
 * Dates a series falls on, in order, from its first date. `stop` ends the walk early (the read
 * window's end). Until and count are applied here; exdates are not.
 */
export function seriesDates(row: RecurringRow, stop: number): string[] {
  const rule = row.recurrence
  if (!rule || !isRepeating(row)) return [ymd(row.startsAt)]
  const first = startOfDay(row.startsAt)
  const until = rule.until ? parseYmd(rule.until) : null
  const out: string[] = []
  const done = (day: Date): boolean =>
    (until !== null && day > until) ||
    day.getTime() >= stop ||
    (rule.count !== null && out.length >= rule.count) ||
    out.length >= MAX_OCCURRENCES * 4
  if (rule.freq === 'monthly') {
    // The same day of the month; months without that day (the 31st in June) are skipped.
    for (let k = 0; k < 2400; k += rule.interval) {
      const day = new Date(first.getFullYear(), first.getMonth() + k, first.getDate())
      if (day.getDate() !== first.getDate()) continue
      if (done(day)) break
      out.push(ymd(day))
    }
    return out
  }
  // Daily and weekly: walk day by day (cheap at these sizes).
  const day = new Date(first)
  for (let guard = 0; guard < 40_000 && !done(day); guard++) {
    if (matches(rule, first, day)) out.push(ymd(day))
    day.setDate(day.getDate() + 1)
  }
  return out
}

/**
 * Every occurrence that overlaps [from, to): one-off events as they are, repeating events once
 * per date they fall on (minus skipped dates). Sorted by start.
 */
export function expandEvents<T extends RecurringRow>(
  rows: readonly T[],
  from: number,
  to: number,
): Occurrence<T>[] {
  const out: Occurrence<T>[] = []
  for (const row of rows) {
    if (!isRepeating(row)) {
      if (row.endsAt > from && row.startsAt < to)
        out.push({ ...row, key: row.id, series: null, date: ymd(row.startsAt) })
      continue
    }
    const length = Math.max(0, row.endsAt - row.startsAt)
    const skip = new Set(row.exdates ?? [])
    let made = 0
    for (const date of seriesDates(row, to)) {
      if (skip.has(date)) continue
      const day = parseYmd(date)
      if (!day) continue
      const startsAt = onDay(day, row.startsAt)
      const endsAt = startsAt + length
      if (endsAt <= from || startsAt >= to) continue
      out.push({ ...row, startsAt, endsAt, key: `${row.id}@${date}`, series: row.id, date })
      if (++made >= MAX_OCCURRENCES) break
    }
  }
  return out.sort((a, b) => a.startsAt - b.startsAt)
}

/** The first occurrence of a series at or after `time` (by its end), or null if it has ended. */
export function nextOccurrence<T extends RecurringRow>(row: T, time: number): Occurrence<T> | null {
  // Look a year ahead at most: enough for monthly rules with a long interval.
  return expandEvents([row], time, time + 400 * DAY)[0] ?? null
}

/** The occurrence of a series nearest to `time` (before or after), for "move the one on…". */
export function nearestOccurrence<T extends RecurringRow>(
  row: T,
  time: number,
): Occurrence<T> | null {
  const around = expandEvents([row], time - 30 * DAY, time + 30 * DAY)
  let best: Occurrence<T> | null = null
  for (const o of around)
    if (!best || Math.abs(o.startsAt - time) < Math.abs(best.startsAt - time)) best = o
  return best
}

/** The day before a "YYYY-MM-DD" date. */
export function dayBefore(date: string): string {
  const d = parseYmd(date)
  if (!d) return date
  d.setDate(d.getDate() - 1)
  return ymd(d)
}

/**
 * "From `date` on, it's at a new time": the old series ends the day before, and the new series
 * (same rule, new times) starts on the new start's date. The new series keeps the old end rule
 * (until date), but a count restarts with what is left of it. Returns the patch for the old row
 * and the recurrence for the new one.
 */
export function splitSeries(
  row: RecurringRow & { recurrence: Recurrence },
  date: string,
  newStartsAt: number,
): { oldPatch: { recurrence: Recurrence }; newRecurrence: Recurrence } {
  const before = seriesDates(row, startOfDay(parseYmd(date)?.getTime() ?? newStartsAt).getTime())
  const rule = row.recurrence
  const oldPatch = {
    recurrence: { ...rule, until: dayBefore(date), count: null },
  }
  // A weekly rule on one weekday follows the move to the new weekday.
  const oldDay = new Date(row.startsAt).getDay()
  const newDay = new Date(newStartsAt).getDay()
  const byWeekday =
    rule.freq === 'weekly' && rule.byWeekday.length <= 1 && newDay !== oldDay
      ? [newDay]
      : rule.byWeekday
  const newRecurrence: Recurrence = {
    ...rule,
    byWeekday,
    count: rule.count !== null ? Math.max(1, rule.count - before.length) : null,
  }
  return { oldPatch, newRecurrence }
}

/** Whether the series still has any occurrence on or after its first date (not all skipped). */
export function seriesIsEmpty(row: RecurringRow): boolean {
  if (!isRepeating(row)) return false
  const skip = new Set(row.exdates ?? [])
  const rule = row.recurrence as Recurrence
  if (rule.until === null && rule.count === null) return false
  return seriesDates(row, Number.POSITIVE_INFINITY).every((d) => skip.has(d))
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** "Every Tuesday", "Every 2 weeks on Mon, Wed until 31 Jan 2027", "Daily, 10 times". */
export function describeRecurrence(rule: Recurrence | null | undefined, startsAt: number): string {
  if (!rule) return 'Does not repeat'
  const n = rule.interval
  let text: string
  if (rule.freq === 'daily') text = n === 1 ? 'Every day' : `Every ${n} days`
  else if (rule.freq === 'monthly')
    text = `${n === 1 ? 'Every month' : `Every ${n} months`} on the ${new Date(startsAt).getDate()}${ordinal(new Date(startsAt).getDate())}`
  else {
    const days = (rule.byWeekday.length ? rule.byWeekday : [new Date(startsAt).getDay()])
      .slice()
      .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    const names =
      days.length === 1
        ? (WEEKDAY_NAMES[days[0] ?? 0] ?? '')
        : days.map((d) => (WEEKDAY_NAMES[d] ?? '').slice(0, 3)).join(', ')
    text = n === 1 ? `Every ${names}` : `Every ${n} weeks on ${names}`
  }
  if (rule.until) {
    const d = parseYmd(rule.until)
    if (d)
      text += ` until ${d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}`
  } else if (rule.count !== null) text += `, ${rule.count} time${rule.count === 1 ? '' : 's'}`
  return text
}

function ordinal(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return 'th'
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
}

/** Weekday codes ("tue") or names ("Tuesday") to numbers; unknown ones are dropped. */
export function weekdayNumbers(values: readonly string[]): number[] {
  const out = new Set<number>()
  for (const v of values) {
    const i = WEEKDAY_CODES.indexOf(v.trim().toLowerCase().slice(0, 3) as WeekdayCode)
    if (i !== -1) out.add(i)
  }
  return [...out]
}
