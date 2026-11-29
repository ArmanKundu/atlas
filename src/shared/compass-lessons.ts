import type { CompassTask } from './compass-tasks'
import { shortSubject } from './compass-tasks'

/**
 * Compass lessons (one per timetabled class period) and the plans teachers attach to them,
 * plus the short "school briefing" the chat assistant gets so it can answer "what's due today?".
 */

export interface LessonPlanRef {
  fileAssetId: string
  wikiNodeId: number | null
  name: string
}

export interface CompassLesson {
  id: string
  activityId: string
  className: string
  subject: string
  start: string
  end: string | null
  room: string
  teacher: string
  plan: LessonPlanRef | null
}

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})
const str = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : ''

const DAY = 86_400_000
/** Lessons kept from each class: two weeks back (daily review), four ahead. */
export const LESSONS_BACK_DAYS = 14
export const LESSONS_AHEAD_DAYS = 28

/** Class ids from `Activity.svc/GetMyToolbarClasses` ("…Activity.aspx#activity/172412"). */
export function classIdsFrom(toolbar: unknown): string[] {
  const list = Array.isArray(obj(toolbar)['d']) ? (obj(toolbar)['d'] as unknown[]) : []
  const ids = list
    .map((c) => /activity\/(\d+)/i.exec(str(obj(c)['url']))?.[1] ?? '')
    .filter(Boolean)
  return [...new Set(ids)]
}

/** Lessons from one `Activity.svc/GetLessonsByActivityId` answer, near `now` only. */
export function parseLessons(answer: unknown, now: number): CompassLesson[] {
  const d = obj(obj(answer)['d'])
  const instances = Array.isArray(d['Instances']) ? (d['Instances'] as unknown[]) : []
  const from = now - LESSONS_BACK_DAYS * DAY
  const to = now + LESSONS_AHEAD_DAYS * DAY
  const out: CompassLesson[] = []
  for (const item of instances) {
    const i = obj(item)
    const start = str(i['st'])
    const at = Date.parse(start)
    if (!Number.isFinite(at) || at < from || at > to) continue
    const lp = obj(i['lp'])
    const fileAssetId = str(lp['fileAssetId'])
    out.push({
      id: str(i['id']),
      activityId: str(i['ActivityId']) || str(d['ActivityId']),
      className: str(i['ActivityDisplayName']) || str(d['ActivityDisplayName']),
      subject: str(i['SubjectName']),
      start,
      end: str(i['fn']) || null,
      room: str(i['l']),
      teacher: str(i['ManagerTextReadable']) || str(i['m']),
      plan: fileAssetId
        ? {
            fileAssetId,
            wikiNodeId: Number(lp['wnid']) || null,
            name: str(lp['name']) || 'Lesson plan',
          }
        : null,
    })
  }
  return out
}

/** Fills a lesson-plan URL template: `{fa}` is the file id, `{wnid}` the wiki node. */
export function planUrl(template: string, plan: LessonPlanRef): string {
  return template
    .replaceAll('{fa}', encodeURIComponent(plan.fileAssetId))
    .replaceAll('{wnid}', plan.wikiNodeId === null ? '' : String(plan.wikiNodeId))
}

/** Turns a URL Compass used to load a plan into a template, or null if it isn't one. */
export function templateFrom(url: string, plan: LessonPlanRef): string | null {
  if (!url.includes(plan.fileAssetId)) return null
  let t = url.split(plan.fileAssetId).join('{fa}')
  if (plan.wikiNodeId !== null) t = t.replace(new RegExp(`=${plan.wikiNodeId}(?=&|$)`), '={wnid}')
  return t
}

/** Where Compass usually serves lesson-plan files; tried until one answers with a file. */
export const PLAN_URL_GUESSES = [
  '/Services/FileAssets.svc/DownloadFile?id={fa}&nodeId={wnid}',
  '/Services/FileDownload/FileRequestHandler?FileDownloadType=1&file={fa}&nodeId={wnid}',
  '/Services/FileAssets.svc/DownloadFile?id={fa}',
]

/** The local calendar day of a time, as YYYY-MM-DD. */
export function localDay(ms: number): string {
  const d = new Date(ms)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const time = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
const dayName = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })

export interface BriefingEvent {
  title: string
  start: string
  end?: string | null
  kind?: string
}

export interface BriefingInput {
  now: number
  lessons: CompassLesson[]
  tasks: CompassTask[]
  /** Lesson-plan text by file id (already shortened). */
  plans: Record<string, string>
  /** Other calendar items (tutoring, Planner study blocks, SAC dates). */
  events: BriefingEvent[]
  syncedAt: number | null
}

const clip = (s: string, n: number): string =>
  s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s

/**
 * A compact, factual summary of the student's school day and to-dos for the assistant's system
 * prompt. Empty when there is nothing synced.
 */
export function schoolBriefing(input: BriefingInput): string {
  const { now, lessons, tasks, plans, events } = input
  if (!lessons.length && !tasks.length && !events.length) return ''
  const today = localDay(now)
  const tomorrow = localDay(now + DAY)
  const lines: string[] = []
  const lessonLine = (l: CompassLesson): string => {
    const plan = l.plan ? plans[l.plan.fileAssetId] : undefined
    const where = [l.room, l.teacher].filter(Boolean).join(', ')
    return `- ${time(l.start)} ${shortSubject(l.subject) || l.className}${where ? ` (${where})` : ''}${
      plan
        ? `\n  Lesson plan: ${clip(plan.replace(/\s+/g, ' '), 600)}`
        : l.plan
          ? ' [lesson plan posted, not yet read]'
          : ''
    }`
  }
  const sorted = [...lessons].sort((a, b) => a.start.localeCompare(b.start))
  for (const [label, day] of [
    ['Today', today],
    ['Tomorrow', tomorrow],
  ] as const) {
    const ls = sorted.filter((l) => localDay(Date.parse(l.start)) === day)
    const es = events
      .filter((e) => localDay(Date.parse(e.start)) === day)
      .sort((a, b) => a.start.localeCompare(b.start))
    if (!ls.length && !es.length) continue
    lines.push(`${label} (${dayName(`${day}T12:00:00`)}):`)
    lines.push(...ls.map(lessonLine))
    lines.push(...es.map((e) => `- ${time(e.start)} ${e.title}${e.kind ? ` [${e.kind}]` : ''}`))
  }

  const open = tasks.filter((t) => t.status === 'pending' || t.status === 'overdue')
  const overdue = open.filter((t) => t.due && Date.parse(t.due) < now)
  const week = tasks
    .filter((t) => t.due && Date.parse(t.due) >= now - DAY && Date.parse(t.due) <= now + 8 * DAY)
    .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''))
  if (week.length) {
    lines.push('Learning tasks due in the next week:')
    for (const t of week)
      lines.push(
        `- ${dayName(t.due ?? '')}: ${t.name} (${shortSubject(t.subject)}, ${t.category}${
          t.status === 'on-time' || t.status === 'late' ? ', submitted' : ', not submitted'
        })`,
      )
  }
  if (overdue.length) {
    lines.push('Overdue, not submitted:')
    for (const t of overdue.slice(0, 8))
      lines.push(`- ${t.name} (${shortSubject(t.subject)}, was due ${dayName(t.due ?? '')})`)
  }
  const undated = open.filter((t) => !t.due).length
  if (undated) lines.push(`${undated} more tasks are pending with no due date.`)
  const recent = tasks
    .filter((t) => t.hasResults && t.due && Date.parse(t.due) > now - 45 * DAY)
    .slice(0, 5)
  if (recent.length) {
    lines.push('Recent results:')
    for (const t of recent) {
      const grades = t.grades
        .map(
          (g) =>
            `${g.label}: ${g.value}${g.outOf !== null && !g.value.includes('/') ? `/${g.outOf}` : ''}`,
        )
        .join('; ')
      const comment = t.comments[0] ? ` Teacher: "${clip(t.comments[0], 220)}"` : ''
      lines.push(
        `- ${t.name} (${shortSubject(t.subject)}): ${grades || 'feedback given'}.${comment}`,
      )
    }
  }
  if (!lines.length) return ''
  const synced = input.syncedAt
    ? ` Last synced from Compass ${new Date(input.syncedAt).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.`
    : ''
  return [
    `The student's school schedule and to-dos (from their own Compass account and planner).${synced} Use it to answer questions about classes, homework, due dates and feedback; say so if something isn't listed rather than guessing.`,
    ...lines,
  ].join('\n')
}
