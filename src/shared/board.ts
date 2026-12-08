import { z } from 'zod'

/**
 * Tasks (D-092): the shared board where approved friends transcribe and explain VCAA exams on
 * their own Claude plan. The admin opens campaigns (a kind of work for one subject and a year
 * range); everyone else clicks to run them.
 */
export const BOARD_KINDS = ['transcribe', 'explain'] as const
export type BoardKind = (typeof BOARD_KINDS)[number]

export const BOARD_SUBJECTS = [
  'chemistry',
  'mathematical-methods',
  'specialist-mathematics',
  'general-mathematics',
  'biology',
  'accounting',
  'english',
] as const

export const BOARD_KIND_LABEL: Record<BoardKind, { title: string; verb: string; blurb: string }> = {
  transcribe: {
    title: 'Transcribe exams',
    verb: 'Transcribe',
    blurb:
      'Turns each question into clean text with maths and formulas, tags its topics and writes a full-mark answer.',
  },
  explain: {
    title: 'Explain multiple choice',
    verb: 'Explain',
    blurb:
      'Writes why the right option is right and the slip behind each wrong one, for transcribed multiple-choice questions.',
  },
}

export const BoardCampaignSchema = z.object({
  id: z.string(),
  kind: z.enum(BOARD_KINDS),
  subject: z.string(),
  yearFrom: z.number().int(),
  yearTo: z.number().int(),
  note: z.string(),
  open: z.boolean(),
  sort: z.number().int(),
  total: z.number().int(),
  pending: z.number().int(),
  exams: z.number().int(),
  examsLeft: z.number().int(),
  claimed: z.number().int(),
})
export type BoardCampaign = z.infer<typeof BoardCampaignSchema>

export const BoardExamSchema = z.object({
  docId: z.string(),
  year: z.number().int(),
  sitting: z.string(),
  examNo: z.number().int().nullable(),
  title: z.string(),
  total: z.number().int(),
  pending: z.number().int(),
  claimed: z.boolean(),
})
export type BoardExam = z.infer<typeof BoardExamSchema>

export const BoardJobSchema = z.object({
  campaignId: z.string(),
  /** One exam, or null for "every exam in the campaign". */
  docId: z.string().nullable(),
  label: z.string(),
})
export type BoardJob = z.infer<typeof BoardJobSchema>

export const BoardStatusSchema = z.object({
  state: z.enum(['idle', 'running', 'waiting', 'paused', 'no_claude', 'signed_out']),
  /** The exam being worked on now. */
  current: z
    .object({
      label: z.string(),
      kind: z.enum(BOARD_KINDS),
      done: z.number().int(),
      total: z.number().int(),
    })
    .nullable(),
  queue: z.array(BoardJobSchema),
  /** When the Claude usage limit is next retried (ms since epoch). */
  waitingUntil: z.number().nullable(),
  saved: z.number().int(),
  failed: z.number().int(),
  log: z.array(z.string()),
})
export type BoardStatus = z.infer<typeof BoardStatusSchema>

export const BoardCampaignInputSchema = z.object({
  id: z.string().uuid().optional(),
  kind: z.enum(BOARD_KINDS),
  subject: z.enum(BOARD_SUBJECTS),
  yearFrom: z.number().int().min(2000).max(2100),
  yearTo: z.number().int().min(2000).max(2100),
  note: z.string().max(400),
  open: z.boolean(),
  sort: z.number().int().min(-100).max(100),
})
export type BoardCampaignInput = z.infer<typeof BoardCampaignInputSchema>

/** "2023 NHT Exam 2" style label for an exam. */
export function boardExamLabel(e: {
  year: number
  sitting: string
  examNo: number | null
}): string {
  const sitting = e.sitting === 'nht' ? ' NHT' : ''
  return `${e.year}${sitting}${e.examNo ? ` Exam ${e.examNo}` : ''}`
}

/** Question-number order: section, then the number's digits (so 10 comes after 9). */
export function questionOrder(
  a: { section: string | null; number: string | null },
  b: { section: string | null; number: string | null },
): number {
  const s = (a.section ?? '').localeCompare(b.section ?? '')
  if (s) return s
  const n = (x: string | null): number => Number((x ?? '').replace(/\D/g, '')) || 0
  return n(a.number) - n(b.number) || (a.number ?? '').localeCompare(b.number ?? '')
}

/**
 * Splits an exam's questions into batches of at most `size` questions over at most 6 pages
 * (spanning at most 8), like scripts/vcaa/stage-b.mjs.
 */
export function pageBatches<T extends { pages: number[] }>(items: T[], size = 6): T[][] {
  const out: T[][] = []
  let cur: T[] = []
  let pages = new Set<number>()
  for (const item of items) {
    const next = new Set([...pages, ...item.pages])
    const span = next.size ? Math.max(...next) - Math.min(...next) + 1 : 0
    if (cur.length && (cur.length >= size || next.size > 6 || span > 8)) {
      out.push(cur)
      cur = []
      pages = new Set()
    }
    cur.push(item)
    for (const p of item.pages) pages.add(p)
  }
  if (cur.length) out.push(cur)
  return out
}

/** The JSON array in a model reply (it may wrap it in prose or a code fence). */
export function replyArray(text: string): unknown[] {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start === -1 || end <= start) throw new Error('no JSON array in the reply')
  const parsed: unknown = JSON.parse(text.slice(start, end + 1))
  if (!Array.isArray(parsed)) throw new Error('the reply is not an array')
  return parsed
}
