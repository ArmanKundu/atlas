/**
 * Reminders before calendar events. SACs and exams get a heads-up the day before and an hour
 * before; study blocks, lessons and other timed events get one ten minutes before. All-day events
 * and anything already done get none.
 */

const MIN = 60_000

export interface ReminderEvent {
  id: string
  title: string
  kind: string
  startsAt: number
  allDay: boolean
  done: boolean
  /** Address, for going in person. */
  location?: string | null
  /** Online class link. */
  url?: string | null
}

export interface Reminder {
  key: string
  eventId: string
  at: number
  title: string
  body: string
  /** The online link, so the notification can offer "Join online". */
  url: string | null
}

const clock = (t: number): string =>
  new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** Every reminder an event should raise, in time order. */
export function remindersFor(e: ReminderEvent): Reminder[] {
  if (e.done || e.allDay) return []
  const make = (before: number, body: string): Reminder => ({
    key: `${e.id}:${before}`,
    eventId: e.id,
    at: e.startsAt - before * MIN,
    title: e.title,
    body,
    url: e.url ?? null,
  })
  if (e.kind === 'sac' || e.kind === 'exam') {
    const what = e.kind === 'sac' ? 'SAC' : 'Exam'
    return [
      make(24 * 60, `${what} tomorrow at ${clock(e.startsAt)}. A short review tonight helps.`),
      make(60, `${what} in an hour, at ${clock(e.startsAt)}. Good luck.`),
    ]
  }
  if (e.kind === 'due') return [make(24 * 60, `Due tomorrow at ${clock(e.startsAt)}.`)]
  // A class with a link or an address (tuition) gets half an hour's notice to get there or log on.
  const where = [e.url ? 'Online link ready' : '', e.location ? `At ${e.location}` : '']
    .filter(Boolean)
    .join(' · ')
  if (where)
    return [
      make(30, `Starts in 30 minutes, at ${clock(e.startsAt)}. ${where}.`),
      make(10, `Starts in 10 minutes. ${where}.`),
    ]
  return [make(10, `Starts in 10 minutes, at ${clock(e.startsAt)}.`)]
}

/** Reminders whose time fell after the last check and up to now. */
export function dueReminders(events: ReminderEvent[], lastCheck: number, now: number): Reminder[] {
  return events
    .flatMap(remindersFor)
    .filter((r) => r.at > lastCheck && r.at <= now)
    .sort((a, b) => a.at - b.at)
}
