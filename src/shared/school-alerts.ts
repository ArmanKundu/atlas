import type { CompassLesson } from './compass-lessons'
import type { CompassTask } from './compass-tasks'
import { shortSubject } from './compass-tasks'
import type { ReminderEvent } from './reminders'

/**
 * Notifications from school: a lesson plan was posted, a result was released (with a tip to
 * improve). Only things not seen before are announced; the first sync marks everything seen so
 * a new install doesn't flood the student.
 */

export interface SchoolAlert {
  key: string
  title: string
  body: string
  /** Where clicking the notification opens. */
  route: string
}

type Lesson = CompassLesson & { planText: string | null }

const DAY = 86_400_000

const firstSentence = (text: string): string => {
  const clean = text.replace(/\s+/g, ' ').trim()
  const m = /^(.{12,180}?[.!?])(\s|$)/.exec(clean)
  return m?.[1] ?? clean.slice(0, 160)
}

/** A short "how to improve" line from the teacher's comment, or from the mark itself. */
export function improvementTip(task: CompassTask): string {
  if (task.comments[0]) return `Teacher: ${firstSentence(task.comments[0])}`
  if (task.percent === null) return 'Open it in Atlas to see the feedback.'
  if (task.percent >= 85) return 'Strong result. Ask Atlas which marks you dropped.'
  if (task.percent >= 65) return 'Ask Atlas to turn the lost marks into a practice set.'
  return 'Ask Atlas to go through it with you and plan a catch-up.'
}

export function schoolAlerts(input: {
  seen: readonly string[] | null
  tasks: CompassTask[]
  lessons: Lesson[]
  now: number
}): { alerts: SchoolAlert[]; seen: string[] } {
  const { tasks, lessons, now } = input
  const candidates: SchoolAlert[] = []
  for (const l of lessons) {
    const at = Date.parse(l.start)
    if (!l.plan || !l.planText || at < now - DAY || at > now + 3 * DAY) continue
    const when = new Date(at).toLocaleDateString('en-AU', { weekday: 'long' })
    candidates.push({
      key: `plan:${l.plan.fileAssetId}`,
      title: `Lesson plan posted: ${shortSubject(l.subject) || l.className}`,
      body: `${when}: ${firstSentence(l.planText)}`,
      route: '/school',
    })
  }
  for (const t of tasks) {
    if (!t.hasResults) continue
    const mark =
      t.grades.find((g) => /total/i.test(g.label)) ?? t.grades.find((g) => g.percent !== null)
    const score = mark
      ? `${mark.value}${mark.outOf !== null && !mark.value.includes('/') ? `/${mark.outOf}` : ''}`
      : (t.headline ?? 'Feedback')
    candidates.push({
      key: `result:${t.id}`,
      title: `Result released: ${t.name}`,
      body: `${shortSubject(t.subject)}: ${score}. ${improvementTip(t)}`,
      route: '/school',
    })
  }
  const keys = candidates.map((c) => c.key)
  if (input.seen === null) return { alerts: [], seen: keys }
  const seen = new Set(input.seen)
  return {
    alerts: candidates.filter((c) => !seen.has(c.key)),
    seen: [...new Set([...input.seen, ...keys])].slice(-2000),
  }
}

/** Compass lessons as reminder events, so each class gets "starts in 10 minutes". */
export function lessonEvents(lessons: CompassLesson[], from: number, to: number): ReminderEvent[] {
  return lessons.flatMap((l) => {
    const at = Date.parse(l.start)
    if (!Number.isFinite(at) || at < from || at > to) return []
    const where = l.room ? ` in ${l.room}` : ''
    return [
      {
        id: `compass:${l.id}`,
        title: `${shortSubject(l.subject) || l.className}${where}`,
        kind: 'lesson',
        startsAt: at,
        allDay: false,
        done: false,
      },
    ]
  })
}
