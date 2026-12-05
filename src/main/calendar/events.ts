import { expandEvents, type Occurrence, type RecurringRow } from '@shared/recurrence'
import type { Recurrence } from '@shared/recurrence'
import type { Database } from '../db/database'

/** A planner event as the main process needs it (reminders, the assistant's briefing). */
export interface EventRow extends RecurringRow {
  title: string
  kind: string
  source: string
  allDay: boolean
  done: boolean
  location: string | null
  url: string | null
}

/**
 * Every event happening in [from, to), repeating ones once per occurrence. One-offs are found
 * with a time filter; repeating rows are few, so they are all read and expanded.
 */
export function eventsBetween(db: Database, from: number, to: number): Occurrence<EventRow>[] {
  const rows = db
    .all(
      `SELECT * FROM calendar_events WHERE deleted_at IS NULL
       AND ((starts_at < ? AND ends_at > ?) OR (recurrence IS NOT NULL AND recurrence != 'null'))`,
      to,
      from,
    )
    .map((raw) => db.decode('calendar_events', raw))
    .map((r): EventRow => ({
      id: String(r['id']),
      title: String(r['title']),
      kind: String(r['kind']),
      source: String(r['source']),
      startsAt: Number(r['startsAt']),
      endsAt: Number(r['endsAt']),
      allDay: Boolean(r['allDay']),
      done: Boolean(r['done']),
      location: (r['location'] as string | null) ?? null,
      url: (r['url'] as string | null) ?? null,
      recurrence: (r['recurrence'] as Recurrence | null) ?? null,
      exdates: Array.isArray(r['exdates']) ? (r['exdates'] as string[]) : [],
      seriesId: (r['seriesId'] as string | null) ?? null,
      originalDate: (r['originalDate'] as string | null) ?? null,
    }))
  return expandEvents(rows, from, to)
}
