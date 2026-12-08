/**
 * Quick capture: rough notes typed in a hurry (in class, on the way out) that Atlas sorts into
 * cards (homework, tuition, exam, other), reads a due date from, and can put on the planner.
 *
 * Everything here is plain functions with no Electron or database, so it is tested on its own.
 * The AI sorts when it can; `fallbackSort` does a plainer job offline, so capture never fails.
 */
import { z } from 'zod'

/* ---------- Tags ---------- */

export interface CaptureTag {
  id: string
  label: string
  /** Hex colour: tints the card's glass, the chip and the sticky. */
  colour: string
}

export const DEFAULT_TAGS: CaptureTag[] = [
  { id: 'homework', label: 'Homework', colour: '#3478f6' },
  { id: 'tuition', label: 'Tuition', colour: '#8a5cf6' },
  { id: 'exam', label: 'Exam', colour: '#f0453a' },
  { id: 'other', label: 'Other', colour: '#8e8e93' },
]

/** The tag to use when nothing fits. */
export const FALLBACK_TAG = 'other'

export function tagById(tags: CaptureTag[], id: string): CaptureTag {
  return (
    tags.find((t) => t.id === id) ??
    tags.find((t) => t.id === FALLBACK_TAG) ??
    tags[0] ?? { id: FALLBACK_TAG, label: 'Other', colour: '#8e8e93' }
  )
}

/** Tags as saved in settings: anything damaged falls back to the defaults. */
export const TagListSchema = z
  .array(
    z.object({
      id: z.string().trim().min(1).max(40),
      label: z.string().trim().min(1).max(30),
      colour: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    }),
  )
  .min(1)
  .max(12)

export function readTags(value: unknown): CaptureTag[] {
  const parsed = TagListSchema.safeParse(value)
  return parsed.success ? parsed.data : DEFAULT_TAGS
}

/* ---------- Dates ---------- */

const DAY = 86_400_000
const WEEKDAYS: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
}
const MONTHS: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
}
const WEEKDAY_WORDS = Object.keys(WEEKDAYS)
  .sort((a, b) => b.length - a.length)
  .join('|')
const MONTH_WORDS = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join('|')

/** Midnight at the start of the local day containing `time`. */
export function dayStart(time: number): number {
  const d = new Date(time)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** A day with no time of its own is stored at noon, so no timezone shift moves it to another day. */
export function noonOf(time: number): number {
  const d = new Date(time)
  d.setHours(12, 0, 0, 0)
  return d.getTime()
}

function addDays(time: number, days: number): number {
  const d = new Date(time)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

export function localDateKey(time: number): string {
  const d = new Date(time)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Whole local days from `now` to `time` (negative when it is in the past). */
export function daysUntil(time: number, now: number): number {
  return Math.round((dayStart(time) - dayStart(now)) / DAY)
}

export interface ParsedDue {
  /** Noon of the day when no time was given, else the exact time; null when no date was found. */
  dueAt: number | null
  /** True when the student gave a day but no time. */
  allDay: boolean
  /** The text with the date words taken out. */
  rest: string
  /** The words that were read as the date, for showing what was understood. */
  matched: string | null
}

function clockIn(text: string): { hours: number; minutes: number; matched: string } | null {
  const ampm = /\b(?:by|at|before|@)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text)
  if (ampm) {
    let hours = Number(ampm[1]) % 12
    if (ampm[3]?.toLowerCase() === 'pm') hours += 12
    const minutes = Number(ampm[2] ?? 0)
    if (hours <= 23 && minutes <= 59) return { hours, minutes, matched: ampm[0] }
  }
  const h24 = /\b(?:by|at|before|@)\s*([01]?\d|2[0-3]):([0-5]\d)\b/i.exec(text)
  if (h24) return { hours: Number(h24[1]), minutes: Number(h24[2]), matched: h24[0] }
  return null
}

/**
 * Reads a due date from rough words: today, tonight, tomorrow, weekdays ("fri", "next mon"),
 * "in 3 days", "end of week", "next week", and dates like "12/12", "12 dec" or "dec 12". Day
 * first, as in Australia. A weekday that is today's weekday means the one a week away.
 */
export function parseDue(input: string, now: number): ParsedDue {
  let text = input
  const today = dayStart(now)
  let day: number | null = null
  let matched: string | null = null
  const take = (regex: RegExp, resolve: (m: RegExpExecArray) => number | null): void => {
    if (day !== null) return
    const m = regex.exec(text)
    if (!m) return
    const value = resolve(m)
    if (value === null) return
    day = value
    matched = m[0].trim()
    text = text.replace(m[0], ' ')
  }

  take(/\b(today|tonight|this (?:morning|afternoon|evening|arvo))\b/i, () => today)
  take(/\b(tomorrow|tmrw|tmr|tomorow)\b/i, () => addDays(today, 1))
  take(/\bin\s+(\d{1,2})\s*(days?|d|weeks?|wks?|w)\b/i, (m) => {
    const n = Number(m[1])
    return addDays(today, /^w/i.test(m[2] ?? '') ? n * 7 : n)
  })
  take(/\bend of (?:the )?week\b|\bthis week\b/i, () => {
    const dow = new Date(today).getDay()
    const toFriday = (5 - dow + 7) % 7
    return addDays(today, toFriday)
  })
  take(/\bnext week\b/i, () => {
    const dow = new Date(today).getDay()
    return addDays(today, (8 - dow) % 7 || 7)
  })
  take(new RegExp(`\\b(?:(next|this|on)\\s+)?(${WEEKDAY_WORDS})\\b`, 'i'), (m) => {
    const target = WEEKDAYS[(m[2] ?? '').toLowerCase()]
    if (target === undefined) return null
    const dow = new Date(today).getDay()
    let ahead = (target - dow + 7) % 7
    if (ahead === 0) ahead = 7
    // "next fri" said on a Monday is the Friday of next week, not this week's.
    if (
      (m[1] ?? '').toLowerCase() === 'next' &&
      dow !== 0 &&
      today + ahead * DAY < nextMonday(today)
    )
      ahead += 7
    return addDays(today, ahead)
  })
  take(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\b/, (m) => {
    const dayNum = Number(m[1])
    const month = Number(m[2]) - 1
    if (dayNum < 1 || dayNum > 31 || month < 0 || month > 11) return null
    return resolveDate(today, month, dayNum, m[3] ? Number(m[3]) : null)
  })
  take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_WORDS})\\b`, 'i'), (m) => {
    const month = MONTHS[(m[2] ?? '').toLowerCase()]
    const dayNum = Number(m[1])
    if (month === undefined || dayNum < 1 || dayNum > 31) return null
    return resolveDate(today, month, dayNum, null)
  })
  take(new RegExp(`\\b(${MONTH_WORDS})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), (m) => {
    const month = MONTHS[(m[1] ?? '').toLowerCase()]
    const dayNum = Number(m[2])
    if (month === undefined || dayNum < 1 || dayNum > 31) return null
    return resolveDate(today, month, dayNum, null)
  })

  if (day === null) return { dueAt: null, allDay: true, rest: tidy(input), matched: null }

  const clock = clockIn(text)
  if (clock) text = text.replace(clock.matched, ' ')
  // "due", "by" and "on" left hanging where the date used to be.
  text = text
    .replace(/\b(?:due|by|on|for|before)\s*$/i, ' ')
    .replace(/\b(?:due|by|on)\s+(?=[,.;]|$)/gi, ' ')
  const base = new Date(day)
  if (clock) base.setHours(clock.hours, clock.minutes, 0, 0)
  else base.setHours(12, 0, 0, 0)
  return {
    dueAt: base.getTime(),
    allDay: !clock,
    rest: tidy(text),
    matched: [matched, clock?.matched.trim()].filter(Boolean).join(' '),
  }
}

function nextMonday(from: number): number {
  const dow = new Date(from).getDay()
  return addDays(from, (8 - dow) % 7 || 7)
}

function resolveDate(
  today: number,
  month: number,
  dayNum: number,
  year: number | null,
): number | null {
  const thisYear = new Date(today).getFullYear()
  const fullYear = year === null ? thisYear : year < 100 ? 2000 + year : year
  const candidate = new Date(fullYear, month, dayNum)
  // Rolled over (31 Feb): not a real date.
  if (candidate.getMonth() !== month) return null
  // A date already gone this year means next year's, unless a year was given.
  if (year === null && candidate.getTime() < today) candidate.setFullYear(thisYear + 1)
  return candidate.getTime()
}

function tidy(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/^[\s,.;:-]+|[\s,;:-]+$/g, '')
    .trim()
}

/* ---------- Showing a due date ---------- */

export type DueTone = 'none' | 'overdue' | 'today' | 'soon' | 'later'

export function dueLabel(
  dueAt: number | null,
  now: number,
  allDay = true,
): { text: string; tone: DueTone } {
  if (dueAt === null) return { text: 'No date', tone: 'none' }
  const days = daysUntil(dueAt, now)
  const time = allDay
    ? ''
    : ` ${new Date(dueAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
  const weekday = new Date(dueAt).toLocaleDateString(undefined, { weekday: 'short' })
  const date = new Date(dueAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  if (days < 0)
    return {
      text: `Overdue · ${days === -1 ? 'yesterday' : `${weekday} ${date}`}`,
      tone: 'overdue',
    }
  if (days === 0) return { text: `Due today${time}`, tone: 'today' }
  if (days === 1) return { text: `Due tomorrow${time}`, tone: 'soon' }
  if (days < 7) return { text: `Due ${weekday}${time}`, tone: 'soon' }
  return { text: `Due ${date}`, tone: 'later' }
}

/** The planner's to-do column a card with this date belongs in. */
export function plannerGroup(dueAt: number | null, now: number): string {
  if (dueAt === null) return 'Unscheduled'
  const days = daysUntil(dueAt, now)
  return days <= 7 ? 'This week' : days <= 31 ? 'This month' : 'Unscheduled'
}

/* ---------- Cards ---------- */

export interface Subtask {
  text: string
  done: boolean
}

export interface CaptureDraft {
  title: string
  tag: string
  subjectId: string | null
  dueAt: number | null
  allDay: boolean
  subtasks: Subtask[]
  notes: string
}

export interface SubjectRef {
  id: string
  name: string
}

/**
 * The subject a few rough words point at: a whole word of a subject's name, or a short form of
 * one ("spec" for Specialist, "chem" for Chemistry), as long as only one subject fits.
 */
export function guessSubject(text: string, subjects: SubjectRef[]): string | null {
  const tokens = text.toLowerCase().match(/[a-z]{3,}/g) ?? []
  const words: { id: string; words: string[] }[] = subjects.map((s) => ({
    id: s.id,
    words: s.name.toLowerCase().match(/[a-z]{3,}/g) ?? [],
  }))
  let best: { id: string; score: number } | null = null
  let tie = false
  for (const s of words) {
    let score = 0
    for (const token of tokens) {
      if (s.words.includes(token)) score = Math.max(score, 100 + token.length)
      else if (token.length >= 3 && s.words.some((w) => w.startsWith(token) && w !== token))
        score = Math.max(score, token.length)
    }
    if (score === 0) continue
    if (!best || score > best.score) {
      best = { id: s.id, score }
      tie = false
    } else if (score === best.score) tie = true
  }
  return best && !tie ? best.id : null
}

const TAG_WORDS: [string, RegExp][] = [
  ['exam', /\b(sac|exam|test|trial|assessment|oral|prac exam|quiz|revision for)\b/i],
  ['tuition', /\b(tuition|tutor|tutoring|coaching|class with)\b/i],
  [
    'homework',
    /\b(homework|hw|due|worksheet|chapter|chapters|ch\.?\s*\d|ex(?:ercise)?s?\.?\s*\d|questions?|read(?:ing)?|essay|report|assignment|task|finish|complete|revise|review|submit|hand in|prac|draft)\b/i,
  ],
]

export function guessTag(text: string, tags: CaptureTag[]): string {
  for (const [id, regex] of TAG_WORDS)
    if (regex.test(text) && tags.some((t) => t.id === id)) return id
  return tags.some((t) => t.id === FALLBACK_TAG) ? FALLBACK_TAG : (tags[0]?.id ?? FALLBACK_TAG)
}

/** Capital letter first, no trailing full stop; everything else left as typed. */
export function tidyTitle(text: string): string {
  const t = text
    .replace(/\s+/g, ' ')
    .replace(/^[-•*\d.)\s]+/, '')
    .replace(/[.\s]+$/, '')
    .trim()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t
}

/**
 * The offline sorter: one card per line (or `;`), a date read out of the words, a tag and subject
 * guessed from keywords. Plainer than the AI, but it never fails and never needs a network.
 */
export function fallbackSort(
  text: string,
  ctx: { now: number; tags: CaptureTag[]; subjects: SubjectRef[] },
): CaptureDraft[] {
  const lines = text
    .split(/\r?\n|;/)
    .map((l) => l.trim())
    .filter(Boolean)
  const out: CaptureDraft[] = []
  for (const line of lines) {
    const due = parseDue(line, ctx.now)
    const title = tidyTitle(due.rest || line)
    if (!title) continue
    out.push({
      title,
      tag: guessTag(line, ctx.tags),
      subjectId: guessSubject(line, ctx.subjects),
      dueAt: due.dueAt,
      allDay: due.allDay,
      subtasks: [],
      notes: '',
    })
  }
  return out
}

/* ---------- The AI's sort ---------- */

const SortItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  tag: z.string().trim().max(40).nullish(),
  subject: z.string().trim().max(120).nullish(),
  due: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  time: z
    .string()
    .regex(/^\d{1,2}:\d{2}$/)
    .nullish(),
  subtasks: z.array(z.string().trim().min(1).max(200)).max(20).nullish(),
  notes: z.string().trim().max(2000).nullish(),
})
export const SortReplySchema = z.object({ items: z.array(SortItemSchema).min(1).max(20) })

/** The instruction sent to the small, fast model that sorts a note. */
export function sortSystemPrompt(): string {
  return `You sort a student's rough, hurried note into separate to-do cards. Be quick and literal; do not invent tasks.

Output ONLY JSON, no commentary and no code fence, in this exact shape:
{"items":[{"title":"short imperative title, at most 8 words","tag":"<one tag id>","subject":"<one subject name or null>","due":"YYYY-MM-DD or null","time":"HH:MM (24 hour) or null","subtasks":["part 1","part 2"],"notes":"anything extra worth keeping, or empty"}]}

Rules:
- One card per distinct job. A job made of several parts ("chapters 4, 5 and 6 and the review") is ONE card with the parts as subtasks.
- tag is exactly one of the listed ids. Pick the closest; use "other" when unsure.
- subject is exactly one of the listed names, or null. Short forms count ("spec" is Specialist).
- Work dates out from today's date and weekday, given below. "Thursday" is the next Thursday. null when no date is given. Never guess a date.
- time only when the student gave a time.
- Fix spelling and abbreviations in titles. Keep the student's meaning and numbers exactly.`
}

export function sortUserPrompt(
  text: string,
  ctx: { now: number; tags: CaptureTag[]; subjects: SubjectRef[] },
): string {
  const today = new Date(ctx.now)
  return `Today is ${today.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} (${localDateKey(ctx.now)}).

Tags (id: label):
${ctx.tags.map((t) => `- ${t.id}: ${t.label}`).join('\n')}

Subjects:
${ctx.subjects.length ? ctx.subjects.map((s) => `- ${s.name}`).join('\n') : '- (none)'}

The note:
"""
${text.slice(0, 4000)}
"""`
}

/** Pulls the first JSON object out of a reply, even when the model wrapped it in a code fence. */
export function extractJson(reply: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(reply)
  const body = fenced?.[1] ?? reply
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(body.slice(start, end + 1))
  } catch {
    return null
  }
}

/** The AI's reply as cards, or null when it was not usable (the caller then uses the fallback). */
export function parseSortReply(
  reply: string,
  ctx: { tags: CaptureTag[]; subjects: SubjectRef[] },
): CaptureDraft[] | null {
  const parsed = SortReplySchema.safeParse(extractJson(reply))
  if (!parsed.success) return null
  return parsed.data.items.map((item) => {
    const subject = item.subject?.toLowerCase().trim()
    const subjectId = subject
      ? (ctx.subjects.find((s) => s.name.toLowerCase() === subject)?.id ??
        guessSubject(subject, ctx.subjects))
      : null
    let dueAt: number | null = null
    let allDay = true
    if (item.due) {
      const [y, m, d] = item.due.split('-').map(Number) as [number, number, number]
      const date = new Date(y, m - 1, d, 12, 0, 0, 0)
      // A date that does not exist (31 Feb) is dropped rather than moved to another day.
      if (date.getMonth() === m - 1 && date.getDate() === d) {
        dueAt = date.getTime()
        if (item.time) {
          const [h, min] = item.time.split(':').map(Number) as [number, number]
          if (h <= 23 && min <= 59) {
            date.setHours(h, min, 0, 0)
            dueAt = date.getTime()
            allDay = false
          }
        }
      }
    }
    const tag = ctx.tags.some((t) => t.id === item.tag) ? (item.tag as string) : FALLBACK_TAG
    return {
      title: tidyTitle(item.title),
      tag,
      subjectId,
      dueAt,
      allDay,
      subtasks: (item.subtasks ?? []).map((text) => ({ text, done: false })),
      notes: item.notes ?? '',
    }
  })
}

/** The instruction for "Clean up": tidy rough text without changing what it says. */
export function cleanSystemPrompt(): string {
  return `You tidy a student's rough notes. Fix spelling, expand obvious abbreviations, add punctuation and capital letters, and lay it out clearly using Markdown: short headings only if there are several topics, "- [ ] " checkbox lines for things to do, bullet points for facts.

Never add facts, tasks, dates or opinions that are not in the note. Never remove anything that matters. Keep the student's own words where they are already clear. Keep numbers, names and units exactly.

Output ONLY the tidied note, with no commentary and no code fence.`
}

/* ---------- Reminders for due cards ---------- */

export interface ReminderCard {
  id: string
  title: string
  dueAt: number | null
  allDay: boolean
  done: boolean
  archived: boolean
}

export interface CardReminder {
  key: string
  cardId: string
  at: number
  title: string
  body: string
}

export interface ReminderTimes {
  /** The evening before, "HH:MM". */
  evening: string
  /** The morning it is due, "HH:MM". */
  morning: string
}

export const DEFAULT_REMINDER_TIMES: ReminderTimes = { evening: '18:00', morning: '07:30' }

export function parseClock(value: string, fallback: string): { h: number; m: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value) ?? /^(\d{1,2}):(\d{2})$/.exec(fallback)
  return { h: Math.min(23, Number(m?.[1] ?? 0)), m: Math.min(59, Number(m?.[2] ?? 0)) }
}

function atClock(day: number, clock: { h: number; m: number }): number {
  const d = new Date(day)
  d.setHours(clock.h, clock.m, 0, 0)
  return d.getTime()
}

/**
 * Notifications for cards with a due date that fall in (from, to]: the evening before, the
 * morning it is due, and an hour before when it has a time. Nothing for done or archived cards.
 */
export function cardReminders(
  cards: ReminderCard[],
  from: number,
  to: number,
  times: ReminderTimes = DEFAULT_REMINDER_TIMES,
): CardReminder[] {
  const evening = parseClock(times.evening, DEFAULT_REMINDER_TIMES.evening)
  const morning = parseClock(times.morning, DEFAULT_REMINDER_TIMES.morning)
  const out: CardReminder[] = []
  for (const card of cards) {
    if (card.done || card.archived || card.dueAt === null) continue
    const due = dayStart(card.dueAt)
    const push = (kind: string, at: number, body: string): void => {
      if (at > from && at <= to)
        out.push({ key: `${card.id}:${kind}`, cardId: card.id, at, title: card.title, body })
    }
    push('eve', atClock(addDays(due, -1), evening), 'Due tomorrow')
    push('morn', atClock(due, morning), 'Due today')
    if (!card.allDay) push('hour', card.dueAt - 3_600_000, 'Due in an hour')
  }
  return out.sort((a, b) => a.at - b.at)
}

/** "2 due today, 1 due tomorrow", or null when nothing is due or overdue. */
export function digestLine(cards: ReminderCard[], now: number): string | null {
  const open = cards.filter((c) => !c.done && !c.archived && c.dueAt !== null)
  const count = (pred: (days: number) => boolean): number =>
    open.filter((c) => pred(daysUntil(c.dueAt as number, now))).length
  const parts = [
    [count((d) => d < 0), 'overdue'],
    [count((d) => d === 0), 'due today'],
    [count((d) => d === 1), 'due tomorrow'],
  ] as const
  const text = parts.filter(([n]) => n > 0).map(([n, label]) => `${n} ${label}`)
  return text.length ? text.join(', ') : null
}

/* ---------- Recording a shortcut ---------- */

export interface KeyPress {
  code: string
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

/**
 * An Electron accelerator ("Alt+Space", "Control+Shift+N") from a key press, or null when it is
 * not a usable global shortcut: a bare letter would steal normal typing, so one modifier is
 * required (function keys are the exception).
 */
export function acceleratorFrom(press: KeyPress, mac: boolean): string | null {
  const code = press.code
  let key: string | null = null
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3)
  else if (/^Digit\d$/.test(code)) key = code.slice(5)
  else if (/^F([1-9]|1\d|2[0-4])$/.test(code)) key = code
  else if (code === 'Space') key = 'Space'
  else if (/^Arrow(Up|Down|Left|Right)$/.test(code)) key = code.slice(5)
  else if (code === 'Enter' || code === 'Tab' || code === 'Backspace') key = code
  if (!key) return null
  const mods: string[] = []
  if (press.ctrlKey) mods.push('Control')
  if (press.altKey) mods.push('Alt')
  if (press.shiftKey) mods.push('Shift')
  if (press.metaKey) mods.push(mac ? 'Command' : 'Super')
  if (mods.length === 0 && !/^F\d/.test(key)) return null
  // Shift alone with a letter is just a capital: not a shortcut either.
  if (mods.length === 1 && mods[0] === 'Shift' && !/^F\d/.test(key)) return null
  return [...mods, key].join('+')
}
