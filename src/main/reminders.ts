import { BrowserWindow, Notification } from 'electron'
import { dueReminders, type ReminderEvent } from '@shared/reminders'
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
      const rows = db.all(
        `SELECT id, title, kind, starts_at, all_day, done, source FROM calendar_events
         WHERE deleted_at IS NULL AND starts_at > ? AND starts_at < ?`,
        now,
        now + 2 * 86_400_000,
      )
      const lessons = this.extra(now, now + 2 * 86_400_000)
      const events: ReminderEvent[] = rows
        .filter((r) => !(lessons.length && r['source'] === 'compass_ical'))
        .map((r) => ({
          id: String(r['id']),
          title: String(r['title']),
          kind: String(r['kind']),
          startsAt: Number(r['starts_at']),
          allDay: Boolean(r['all_day']),
          done: Boolean(r['done']),
        }))
      events.push(...lessons)
      for (const reminder of dueReminders(events, from, now)) {
        const note = new Notification({ title: reminder.title, body: reminder.body })
        note.on('click', () => {
          const win = BrowserWindow.getAllWindows()[0]
          if (!win) return
          if (win.isMinimized()) win.restore()
          win.focus()
          void win.webContents.executeJavaScript(
            reminder.eventId.startsWith('compass:')
              ? "location.hash = '#/school'"
              : "location.hash = '#/planner'",
          )
        })
        note.show()
      }
    } catch (error) {
      this.log.warn('reminders check failed', { error: String(error) })
    }
  }
}
