/**
 * Reads Compass learning tasks (the response of `LearningTasks.svc/GetAllLearningTasksByUserId`)
 * into what the Feedback tab shows: each grading item with its result, the teacher's comment,
 * files the teacher returned and the student's own submissions.
 *
 * Compass keeps results apart from their labels: `students[0].results[].taskGradingItemId`
 * points at `gradingItems[].id`. Comment items have `commentType` set (or a CommentBank measure).
 */

/** "11CHE VCE Chemistry Units 1 and 2" → "Chemistry 1&2". */
export function shortSubject(name: string): string {
  const cleaned = name
    .replace(/^\d{1,2}[A-Z]{2,4}\d?\s+/, '')
    .replace(/^VCE\s+/, '')
    .replace(/\s*Units?\s+(\d)\s+(?:and|&)\s+(\d)/i, ' $1&$2')
    .trim()
  return cleaned || name
}

export type CompassSubmission = 'pending' | 'overdue' | 'on-time' | 'late' | 'unknown'

export interface CompassGrade {
  label: string
  value: string
  primary: boolean
  /** Marks out of, when the label says so ("Grade out of 44"). */
  outOf: number | null
  /** value / outOf, or the value itself for a percentage item; null when not a number. */
  percent: number | null
}

export interface CompassFile {
  name: string
  at: string | null
}

export interface CompassTask {
  id: number
  name: string
  subject: string
  className: string
  category: string
  categoryColour: string | null
  due: string | null
  submitted: string | null
  status: CompassSubmission
  description: string
  grades: CompassGrade[]
  comments: string[]
  teacherFiles: CompassFile[]
  submissions: CompassFile[]
  attachments: string[]
  /** The one number to rank and chart by, when the task has one. */
  percent: number | null
  /** The headline result: the primary grade, else the first non-comment grade. */
  headline: string | null
  hasResults: boolean
}

type Raw = Record<string, unknown>

const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]).map(obj) : [])
const str = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : ''
const strOrNull = (v: unknown): string | null => (str(v) ? str(v) : null)

// Compass's LearningTaskSubmissionStatus.
const STATUS: Record<number, CompassSubmission> = {
  1: 'pending',
  2: 'overdue',
  3: 'on-time',
  4: 'late',
}

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  bull: '•',
  middot: '·',
  deg: '°',
  times: '×',
  divide: '÷',
  plusmn: '±',
  le: '≤',
  ge: '≥',
  ne: '≠',
  rarr: '→',
  larr: '←',
  frac12: '½',
}

/** Decodes HTML entities and tidies spacing; safe to run on text that is already clean. */
export function tidyText(text: string): string {
  return (
    text
      .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
      .replace(/&([a-z]+\d*);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m)
      .replace(/[ \t\u00a0]+/g, ' ')
      .replace(/ *\n */g, '\n')
      // A bullet left alone on its line belongs to the text after it.
      .replace(/•\s*\n+\s*/g, '• ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  )
}

/** Compass descriptions are HTML; the page shows plain text. */
export function stripHtml(html: string): string {
  return tidyText(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h\d)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, ''),
  )
}

function outOfFrom(label: string, max: unknown): number | null {
  const m = /out of\s*(\d+(?:\.\d+)?)/i.exec(label) ?? /\/\s*(\d+(?:\.\d+)?)\s*$/.exec(label)
  if (m?.[1]) return Number(m[1])
  const n = Number(str(max))
  return str(max) && Number.isFinite(n) && n > 0 ? n : null
}

/** "41", "41/44", "85%", "85.5" → a percentage, given what it is out of. */
function percentFrom(value: string, outOf: number | null, isPercent: boolean): number | null {
  const fraction = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(value)
  if (fraction?.[1] && fraction[2] && Number(fraction[2]) > 0)
    return (Number(fraction[1]) / Number(fraction[2])) * 100
  const num = /^\s*(\d+(?:\.\d+)?)\s*%?\s*$/.exec(value)
  if (!num?.[1]) return null
  const n = Number(num[1])
  if (value.includes('%') || isPercent) return n <= 100 ? n : null
  if (outOf) return n <= outOf ? (n / outOf) * 100 : null
  return null
}

/**
 * Which number stands for the whole task. Part marks ("Theory out of 8", "Practical out of 22")
 * often sit beside a total, so a "Total" item wins, then the item out of the most marks, then
 * the primary grade, then the first number.
 */
function headlineNumber(grades: CompassGrade[]): CompassGrade | undefined {
  const numbers = grades.filter((g) => g.percent !== null)
  const total = numbers.find((g) => /total/i.test(g.label))
  if (total) return total
  const marked = numbers.filter((g) => g.outOf !== null)
  if (marked.length > 1) return marked.reduce((a, b) => ((b.outOf ?? 0) > (a.outOf ?? 0) ? b : a))
  return numbers.find((g) => g.primary) ?? numbers[0]
}

const isComment = (item: Raw): boolean =>
  item['commentType'] !== null && item['commentType'] !== undefined
    ? true
    : /commentbank/i.test(str(item['measureUniqueId']))

export function parseTask(raw: Raw, categories: Map<number, { name: string; colour: string }>) {
  const items = arr(raw['gradingItems']).sort(
    (a, b) => Number(a['ordinal'] ?? 0) - Number(b['ordinal'] ?? 0),
  )
  const student = arr(raw['students'])[0] ?? {}
  const results = new Map<string, string>()
  for (const r of arr(student['results'])) {
    const value = str(r['result']).trim()
    if (value) results.set(str(r['taskGradingItemId']), value)
  }
  const grades: CompassGrade[] = []
  const comments: string[] = []
  for (const item of items) {
    const value = results.get(str(item['id']))
    if (!value) continue
    const label = str(item['name']).trim() || 'Result'
    if (isComment(item)) {
      comments.push(stripHtml(value))
      continue
    }
    const outOf = outOfFrom(label, item['max'])
    const isPercent = /percent/i.test(label) || /percent/i.test(str(item['measureUniqueId']))
    grades.push({
      label,
      value,
      primary: item['isPrimaryGrade'] === true,
      outOf,
      percent: percentFrom(value, outOf, isPercent),
    })
  }
  const extraComment = stripHtml(str(student['comments']))
  if (extraComment) comments.push(extraComment)
  const category = categories.get(Number(raw['categoryId']))
  const files = (list: unknown, at: string): CompassFile[] =>
    arr(list)
      .map((f) => ({ name: str(f['fileName']) || str(f['name']), at: strOrNull(f[at]) }))
      .filter((f) => f.name)
  const numeric = headlineNumber(grades)
  const headlineGrade = grades.find((g) => g.primary) ?? grades[0]
  const task: CompassTask = {
    id: Number(raw['id']),
    name: str(raw['name']).trim(),
    subject: str(raw['subjectName']).trim(),
    className: str(raw['activityName']).trim(),
    category: category?.name ?? 'Task',
    categoryColour: category?.colour ?? null,
    due: strOrNull(raw['dueDateTimestamp']),
    submitted: strOrNull(student['submittedTimestamp']),
    status: STATUS[Number(student['submissionStatus'])] ?? 'unknown',
    description: stripHtml(str(raw['description'])),
    grades,
    comments,
    teacherFiles: files(student['teacherResponses'], 'timestamp'),
    submissions: files(student['submissions'], 'timestamp'),
    attachments: arr(raw['attachments'])
      .map((a) => str(a['fileName']) || str(a['name']))
      .filter(Boolean),
    percent: numeric?.percent ?? null,
    headline: headlineGrade ? headlineGrade.value : null,
    hasResults: grades.length > 0 || comments.length > 0,
  }
  return task
}

/** Every learning task in the synced data, newest due first. */
export function parseLearningTasks(results: Record<string, unknown>): CompassTask[] {
  const key = Object.keys(results).find((k) => /GetAllLearningTasksByUserId$/i.test(k))
  if (!key) return []
  const d = obj(obj(results[key])['d'])
  const categoriesKey = Object.keys(results).find((k) => /GetAllTaskCategories$/i.test(k))
  const categories = new Map<number, { name: string; colour: string }>()
  for (const c of arr(categoriesKey ? obj(results[categoriesKey])['d'] : []))
    categories.set(Number(c['categoryId']), {
      name: str(c['categoryName']),
      colour: str(c['categoryColour']),
    })
  return arr(d['data'])
    .map((t) => parseTask(t, categories))
    .filter((t) => t.name)
    .sort((a, b) => (b.due ?? '').localeCompare(a.due ?? '') || b.id - a.id)
}

export interface SubjectSummary {
  subject: string
  tasks: number
  graded: number
  /** Mean of the tasks that have a number. */
  average: number | null
  /** Assessment-category tasks only (SACs, tests). */
  assessmentAverage: number | null
  outstanding: number
}

const mean = (xs: number[]): number | null =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null

export function summariseBySubject(tasks: CompassTask[]): SubjectSummary[] {
  const groups = new Map<string, CompassTask[]>()
  for (const t of tasks) groups.set(t.subject, [...(groups.get(t.subject) ?? []), t])
  return [...groups.entries()]
    .map(([subject, list]) => {
      const numbers = list.flatMap((t) => (t.percent === null ? [] : [t.percent]))
      const assessments = list.flatMap((t) =>
        t.percent !== null && /assess/i.test(t.category) ? [t.percent] : [],
      )
      return {
        subject,
        tasks: list.length,
        graded: list.filter((t) => t.hasResults).length,
        average: mean(numbers),
        assessmentAverage: mean(assessments),
        outstanding: list.filter((t) => t.status === 'pending' || t.status === 'overdue').length,
      }
    })
    .sort((a, b) => a.subject.localeCompare(b.subject))
}
