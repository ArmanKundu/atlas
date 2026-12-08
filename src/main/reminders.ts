import { BrowserWindow, Notification, shell } from 'electron'
import { eventsBetween } from './calendar/events'
import { isSafeExternalUrl } from './security'
import {
  DEFAULT_REMINDER_TIMES,
  cardReminders,
  dayStart,
  digestLine,
  localDateKey,
  parseClock,
  type ReminderCard,
  type ReminderTimes,
} from '@shared/captures'
import { dueReminders, type ReminderEvent } from '@shared/reminders'
import type { Database } from './db/database'
import type { Logger } from './log'
import type { ProfileManager } from './profiles'

const CHECK_MS = 30_000

/**
 * Sends a system notification before planner events (see shared/reminders). Checks every 30
 * seconds and only fires reminders that fell due since the last check, so nothing piles up after
 * the laptop wakes or the app restarts. Turned off with the `reminders.enabled` setting.
 */
export class Reminders {
  private timer: ReturnType<typeof setInterval> | undefined
  private lastCheck = Date.now()
  /** Opens a screen in Atlas's main window (set once the window code exists). */
  openMain: ((hash: string) => void) | undefined

  constructor(
    private readonly profiles: ProfileManager,
    private readonly log: Logger,
    /** Extra timed events (Compass lessons); when there are any, calendar copies are skipped. */
    private readonly extra: (from: number, to: number) => ReminderEvent[] = () => [],
  ) {}

  start(): void {
    this.timer = setInterval(() => this.check(), CHECK_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }

  private check(): void {
    const now = Date.now()
    const since = this.lastCheck
    this.lastCheck = now
    // After a long sleep, drop reminders that are now stale rather than firing a pile at once.
    const from = Math.max(since, now - 5 * 60_000)
    if (!this.profiles.current || !Notification.isSupported()) return
    try {
      const db = this.profiles.db()
      if (!db.getSetting<boolean>('reminders.enabled', true)) return
      const lessons = this.extra(now, now + 2 * 86_400_000)
      const events: ReminderEvent[] = eventsBetween(db, now, now + 2 * 86_400_000)
        .filter((r) => r.startsAt > now)
        .filter((r) => !(lessons.length && r.source === 'compass_ical'))
        .map((r) => ({
          id: r.key,
          title: r.title,
          kind: r.kind,
          startsAt: r.startsAt,
          allDay: r.allDay,
          done: r.done,
          location: r.location,
          url: r.url,
        }))
      events.push(...lessons)
      for (const reminder of dueReminders(events, from, now)) {
        const link = reminder.url
        const note = new Notification({
          title: reminder.title,
          body: reminder.body,
          // macOS shows this as a button on the notification.
          actions: link ? [{ type: 'button', text: 'Join online' }] : [],
        })
        if (link && isSafeExternalUrl(link)) note.on('action', () => void shell.openExternal(link))
        note.on('click', () => {
          const win = BrowserWindow.getAllWindows()[0]
          if (!win) return
          if (win.isMinimized()) win.restore()
          win.focus()
          void win.webContents.executeJavaScript(
            reminder.eventId.startsWith('compass:')
              ? "location.hash = '#/school'"
              : `location.hash = ${JSON.stringify(`#/planner?event=${encodeURIComponent(reminder.eventId)}`)}`,
          )
        })
        note.show()
      }
      this.checkCards(db, from, now)
    } catch (error) {
      this.log.warn('reminders check failed', { error: String(error) })
    }
  }

  /** Quick-capture cards: the evening before and the morning they are due, plus a daily digest. */
  private checkCards(db: Database, from: number, now: number): void {
    if (!db.getSetting<boolean>('capture.remind', true)) return
    const times = db.getSetting<ReminderTimes>('capture.remindTimes', DEFAULT_REMINDER_TIMES)
    const cards: ReminderCard[] = db
      .all(
        'SELECT id, title, due_at, all_day, done, archived FROM captures WHERE deleted_at IS NULL AND done = 0 AND archived = 0 AND due_at IS NOT NULL ORDER BY due_at LIMIT 300',
      )
      .map((r) => ({
        id: String(r['id']),
        title: String(r['title']),
        dueAt: Number(r['due_at']),
        allDay: Boolean(r['all_day']),
        done: false,
        archived: false,
      }))
    const open = (id: string): void =>
      this.openMain?.(`/capture?card=${encodeURIComponent(id)}`) ?? undefined
    for (const reminder of cardReminders(cards, from, now, times)) {
      const note = new Notification({ title: reminder.title, body: reminder.body })
      note.on('click', () => open(reminder.cardId))
      note.show()
    }

    // One line each morning: how much is overdue, due today and due tomorrow.
    if (db.getSetting<boolean>('capture.digest', false)) {
      const clock = parseClock(times.morning, DEFAULT_REMINDER_TIMES.morning)
      const at = new Date(dayStart(now))
      at.setHours(clock.h, clock.m, 0, 0)
      const key = localDateKey(now)
      if (
        at.getTime() > from &&
        at.getTime() <= now &&
        db.getSetting('capture.digestDay', '') !== key
      ) {
        db.setSetting('capture.digestDay', key)
        const line = digestLine(cards, now)
        if (line) {
          const note = new Notification({ title: 'Today', body: line })
          note.on('click', () => this.openMain?.('/capture'))
          note.show()
        }
      }
    }
  }
}
