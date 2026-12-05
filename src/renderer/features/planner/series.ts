import {
  dayBefore,
  isRepeating,
  parseYmd,
  splitSeries,
  type Occurrence,
  type Recurrence,
} from '@shared/recurrence'
import type { CalendarEvent, EVENT_KINDS } from '@shared/models'
import { changed, db } from '@/lib/api'

/** Which occurrences an edit or delete of a repeating event applies to. */
export type Scope = 'one' | 'following' | 'all'

export type EventOccurrence = Occurrence<CalendarEvent>

/** What each event kind is called on screen. */
export const KIND_LABELS: Record<(typeof EVENT_KINDS)[number], string> = {
  lesson: 'Class',
  sac: 'Assessment',
  exam: 'Exam',
  due: 'Due',
  event: 'Event',
  study_block: 'Study block',
}

/** The fields the editor changes. */
export interface EventValues {
  title: string
  kind: CalendarEvent['kind']
  subjectId: string | null
  startsAt: number
  endsAt: number
  notes: string | null
  location: string | null
  url: string | null
  recurrence: Recurrence | null
}

/** The same wall-clock time as `time`, on the date `date` ("YYYY-MM-DD"). */
function atDate(date: string, time: number): number {
  const day = parseYmd(date) ?? new Date(time)
  const t = new Date(time)
  day.setHours(t.getHours(), t.getMinutes(), 0, 0)
  return day.getTime()
}

const source = (kind: EventValues['kind']): 'planner' | 'manual' =>
  kind === 'study_block' ? 'planner' : 'manual'

/** Saves a new event, or an edit to an existing one (for a repeat, to the chosen occurrences). */
export async function saveEvent(
  values: EventValues,
  target: EventOccurrence | null,
  scope: Scope,
): Promise<void> {
  if (!(values.endsAt > values.startsAt)) throw new Error('The end must be after the start.')
  const row = { ...values, source: target?.source ?? source(values.kind) }
  if (!target) {
    await db.create('calendarEvents', row)
  } else if (!target.series) {
    await db.update('calendarEvents', target.id, row)
  } else if (scope === 'one') {
    // This date only: the series skips it and a one-off takes its place.
    await db.update('calendarEvents', target.series, {
      exdates: [...(target.exdates ?? []), target.date],
    })
    await db.create('calendarEvents', {
      ...row,
      recurrence: null,
      seriesId: target.series,
      originalDate: target.date,
    })
  } else if (scope === 'following' && target.recurrence) {
    // From this date on: the old series stops the day before, a new one starts here.
    const series = await db.get('calendarEvents', target.series)
    if (!series || !isRepeating(series)) return
    const rule = values.recurrence ?? target.recurrence
    const { oldPatch, newRecurrence } = splitSeries(
      { ...series, recurrence: target.recurrence },
      target.date,
      values.startsAt,
    )
    await db.update('calendarEvents', target.series, oldPatch)
    await db.create('calendarEvents', {
      ...row,
      recurrence: values.recurrence ? { ...newRecurrence, ...rule } : null,
      exdates: [],
    })
  } else {
    // Every occurrence: keep the series' first date, take the new times and details.
    const series = await db.get('calendarEvents', target.series)
    if (!series) return
    const first = new Date(series.startsAt)
    const firstDate = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-${String(first.getDate()).padStart(2, '0')}`
    const startsAt = atDate(firstDate, values.startsAt)
    await db.update('calendarEvents', target.series, {
      ...row,
      startsAt,
      endsAt: startsAt + (values.endsAt - values.startsAt),
    })
  }
  changed('calendarEvents')
}

/** Deletes an event, or the chosen occurrences of a repeating one. */
export async function deleteEvent(target: EventOccurrence, scope: Scope): Promise<void> {
  if (!target.series) {
    await db.remove('calendarEvents', target.id)
  } else if (scope === 'one') {
    await db.update('calendarEvents', target.series, {
      exdates: [...(target.exdates ?? []), target.date],
    })
  } else if (scope === 'following' && target.recurrence) {
    await db.update('calendarEvents', target.series, {
      recurrence: { ...target.recurrence, until: dayBefore(target.date), count: null },
    })
  } else {
    await db.remove('calendarEvents', target.series)
    // Single dates that were moved out of the series go with it.
    for (const e of await db.list('calendarEvents', { where: { seriesId: target.series } }))
      await db.remove('calendarEvents', e.id)
  }
  changed('calendarEvents')
}
