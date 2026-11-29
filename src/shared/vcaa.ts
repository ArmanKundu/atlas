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
