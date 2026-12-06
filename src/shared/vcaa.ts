import { z } from 'zod'

/**
 * The official VCAA library: exams, examiner reports and study designs kept in the private
 * 'vcaa' bucket of the shared Supabase project (supabase/vcaa-documents.sql). Approved accounts
 * can list them and add any paper to their own library, where it is paired with its report.
 */

/** Atlas subject keys (papers.ts SUBJECT_KEYS) to the subject names used in the VCAA table. */
export const VCAA_SUBJECTS: Record<string, string> = {
  english: 'english',
  chemistry: 'chemistry',
  methods: 'mathematical-methods',
  specialist: 'specialist-mathematics',
  general: 'general-mathematics',
  accounting: 'accounting',
  biology: 'biology',
}

export const OfficialKindSchema = z.enum([
  'exam',
  'report',
  'study_design',
  'sample',
  'specs',
  'aid',
  'other',
])
export type OfficialKind = z.infer<typeof OfficialKindSchema>

export const OfficialDocSchema = z.object({
  id: z.string(),
  subject: z.string(),
  kind: OfficialKindSchema,
  year: z.number().nullable(),
  sitting: z.enum(['main', 'nht']),
  examNo: z.number().nullable(),
  title: z.string(),
  /** True when a PDF exists, so it can go into the library; otherwise it opens as a Word file. */
  hasPdf: z.boolean(),
  /** Already in this profile's library. */
  added: z.boolean(),
})
export type OfficialDoc = z.infer<typeof OfficialDocSchema>

export const OfficialLibrarySchema = z.object({
  state: z.enum(['ready', 'signedOut', 'noAccess', 'unavailable', 'unknownSubject']),
  docs: z.array(OfficialDocSchema),
})
export type OfficialLibrary = z.infer<typeof OfficialLibrarySchema>

/** Per VCAA subject: how many exams and reports there are, and how many are already added. */
export const OfficialOverviewSchema = z.object({
  state: z.enum(['ready', 'signedOut', 'noAccess', 'unavailable']),
  subjects: z.array(
    z.object({
      key: z.string(),
      exams: z.number(),
      reports: z.number(),
      added: z.number(),
      from: z.number().nullable(),
      to: z.number().nullable(),
    }),
  ),
})
export type OfficialOverview = z.infer<typeof OfficialOverviewSchema>

/** Display names for the VCAA subjects, by Atlas subject key. */
export const VCAA_SUBJECT_NAMES: Record<string, string> = {
  english: 'English',
  chemistry: 'Chemistry',
  methods: 'Mathematical Methods',
  specialist: 'Specialist Mathematics',
  general: 'General Mathematics',
  accounting: 'Accounting',
  biology: 'Biology',
}

/** How each subject is written in an official file name, so classifyFile() reads it back. */
const FILE_TOKEN: Record<string, string> = {
  english: 'english',
  chemistry: 'chem',
  'mathematical-methods': 'mathmethods',
  'specialist-mathematics': 'specmaths',
  'general-mathematics': 'generalmaths',
  accounting: 'accounting',
  biology: 'biology',
}

const safe = (text: string): string =>
  text
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)

/**
 * The name a document is saved under in the library. Exams and reports get an official-style
 * name ("2024mathmethods1-exam.pdf", "2024mathmethods1-report.pdf") so they pair up as papers;
 * everything else keeps its title.
 */
export function officialFileName(
  doc: Pick<OfficialDoc, 'subject' | 'kind' | 'year' | 'sitting' | 'examNo' | 'title'>,
  ext = 'pdf',
): string {
  const token = FILE_TOKEN[doc.subject]
  if ((doc.kind === 'exam' || doc.kind === 'report') && doc.year && token) {
    const nht = doc.sitting === 'nht' ? '-nht' : ''
    // Maths has both a report and an assessment guide for the same exam; keep their names apart.
    const guide = /assessment guide/i.test(doc.title) ? '-guide' : ''
    return `${doc.year}${token}${doc.examNo ?? ''}${nht}-${doc.kind}${guide}.${ext}`
  }
  return `${safe(doc.title) || 'VCAA document'}.${ext}`
}

/** Groups exams and reports by year and sitting, newest first, for the Exam page list. */
export function officialYears(docs: OfficialDoc[]): {
  key: string
  year: number
  sitting: 'main' | 'nht'
  exams: OfficialDoc[]
  reports: OfficialDoc[]
}[] {
  const map = new Map<
    string,
    {
      key: string
      year: number
      sitting: 'main' | 'nht'
      exams: OfficialDoc[]
      reports: OfficialDoc[]
    }
  >()
  for (const doc of docs) {
    if ((doc.kind !== 'exam' && doc.kind !== 'report') || !doc.year) continue
    const key = `${doc.year}|${doc.sitting}`
    const entry = map.get(key) ?? {
      key,
      year: doc.year,
      sitting: doc.sitting,
      exams: [],
      reports: [],
    }
    ;(doc.kind === 'exam' ? entry.exams : entry.reports).push(doc)
    map.set(key, entry)
  }
  const byExam = (a: OfficialDoc, b: OfficialDoc): number =>
    (a.examNo ?? 0) - (b.examNo ?? 0) || a.title.localeCompare(b.title)
  return [...map.values()]
    .map((e) => ({ ...e, exams: e.exams.sort(byExam), reports: e.reports.sort(byExam) }))
    .sort((a, b) => b.year - a.year || a.sitting.localeCompare(b.sitting))
}

/** One area of study from a study design, with its topics and their dot points. */
export const CourseAreaSchema = z.object({
  unit: z.number().int().min(1).max(4),
  code: z.string().max(20),
  title: z.string().max(300),
  topics: z
    .array(z.object({ title: z.string().max(300), points: z.array(z.string().max(2000)).max(80) }))
    .max(80),
})
export type CourseArea = z.infer<typeof CourseAreaSchema>

/** A subject's topics from the shared vcaa_topics table (loaded once from the study design). */
export const CourseTopicsSchema = z.object({
  state: z.enum(['ready', 'signedOut', 'noAccess', 'unavailable', 'unknownSubject']),
  source: z.string().nullable(),
  areas: z.array(CourseAreaSchema),
})
export type CourseTopics = z.infer<typeof CourseTopicsSchema>

export interface CourseTopicRow {
  /** Index into the returned rows of this row's area, or null for an area itself. */
  parent: number | null
  title: string
  code: string
  kind: 'area' | 'topic'
  sort: number
  notes: string | null
}

/**
 * The topic rows to add for a subject's units: each area of study not already in the profile
 * (matched by code), then its topics with their dot points as notes.
 */
export function courseTopicRows(
  course: { source: string | null; areas: CourseArea[] },
  focus: '12' | '34' | 'all',
  haveCodes: Set<string>,
  startSort = 0,
): CourseTopicRow[] {
  const rows: CourseTopicRow[] = []
  let sort = startSort
  for (const area of course.areas) {
    if (focus === '34' ? area.unit < 3 : focus === '12' ? area.unit > 2 : false) continue
    if (haveCodes.has(area.code)) continue
    const units = area.code.startsWith('3-4') ? 'Units 3–4' : `Unit ${area.unit}`
    const parent = rows.length
    rows.push({
      parent: null,
      title: (focus === 'all' ? `${units}: ${area.title}` : area.title).slice(0, 300),
      code: area.code,
      kind: 'area',
      sort: sort++,
      notes: course.source ? `From the ${course.source}.` : null,
    })
    area.topics.forEach((topic, i) => {
      rows.push({
        parent,
        title: topic.title.slice(0, 300),
        code: `${area.code}.${i + 1}`,
        kind: 'topic',
        sort: i,
        notes: topic.points.length ? topic.points.map((p) => `- ${p}`).join('\n') : null,
      })
    })
  }
  return rows
}

/** One question of the shared VCAA question bank (public.vcaa_questions). */
export const BankQuestionSchema = z.object({
  id: z.string(),
  year: z.number().nullable(),
  sitting: z.enum(['main', 'nht']),
  examNo: z.number().nullable(),
  section: z.string(),
  number: z.string(),
  qtype: z.enum(['mc', 'written', 'essay']),
  marks: z.number().nullable(),
  /** Clean Markdown when transcribed, else the PDF's raw text. */
  stem: z.string(),
  transcribed: z.boolean(),
  answer: z.string().nullable(),
  /** Multiple choice letters, "A"–"D" (or "E"). */
  options: z.array(z.string()).default([]),
  mcPct: z.record(z.string(), z.number()).nullable(),
  /** Where the question sits on the paper, as page fractions (for a crop of the original). */
  regions: z
    .array(
      z.object({ page: z.number(), x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
    )
    .default([]),
  parts: z.array(
    z.object({
      part: z.string(),
      marks: z.number().nullable(),
      score: z.number().nullable().optional(),
      difficulty: z.enum(['easy', 'medium', 'hard']).nullable().optional(),
    }),
  ),
  reportMd: z.string().nullable(),
  sampleMd: z.string().nullable(),
  /** Shared AI writing, done once for everyone: each option explained, and a model answer. */
  optionsMd: z.string().nullable().default(null),
  modelMd: z.string().nullable().default(null),
  /** State average as % of the marks, and % of students on full marks. */
  average: z.number().nullable(),
  fullPct: z.number().nullable(),
  score: z.number().nullable(),
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable(),
  difficultySource: z.enum(['report', 'ai']).nullable(),
  topics: z.array(z.string()),
  keywords: z.array(z.string()),
})
export type BankQuestion = z.infer<typeof BankQuestionSchema>

export const QuestionBankSchema = z.object({
  state: z.enum(['ready', 'signedOut', 'noAccess', 'unavailable', 'unknownSubject']),
  questions: z.array(BankQuestionSchema),
})
export type QuestionBank = z.infer<typeof QuestionBankSchema>
