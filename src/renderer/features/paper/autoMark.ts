import {
  findQuestions,
  readReport,
  reportKey,
  type FoundPart,
  type FoundQuestion,
  type PageText,
  type ReportLink,
} from '@shared/autopaper'
import type { EntityInput, Paper, Question, QuestionPart } from '@shared/models'
import { withSharedPdf } from '@/features/questions/pdf-cache'
import { changed } from '@/lib/api'
import { call } from '@/lib/ipc'
import type { PDFDocumentProxy } from '@/lib/pdf'

/** Every page's text with its position, the way the detector reads it. */
export async function pageTexts(doc: PDFDocumentProxy): Promise<PageText[]> {
  const pages: PageText[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const view = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    const items: PageText['items'] = []
    for (const item of content.items) {
      if (!('str' in item) || !item.str) continue
      const t = item.transform as number[]
      const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = t
      // Sideways text is the "do not write in this area" strip; skip it.
      if (Math.abs(b) > 0.01 || Math.abs(c) > 0.01) continue
      items.push({
        str: item.str,
        x: e,
        y: view.height - f,
        w: item.width,
        fs: Math.hypot(c, d) || Math.abs(d) || Math.abs(a),
      })
    }
    pages.push({ page: p, width: view.width, height: view.height, items })
    page.cleanup()
  }
  return pages
}

const short = (s: string, n: number): string => (s.length > n ? s.slice(0, n) : s)

/** The paper's parts, with the report's mark table and comments laid over them. */
function mergeParts(paper: FoundPart[], report: FoundPart[] | undefined): QuestionPart[] {
  const fromReport = (report ?? []).filter((p) => p.part)
  const base = fromReport.length ? fromReport : paper
  return base.slice(0, 20).map((p) => {
    // Only an exact match carries marks over: "b" (3 marks) says nothing about "b.i".
    const own = paper.find((x) => x.part === p.part)
    return {
      part: short(p.part, 10),
      marks: p.marks ?? own?.marks ?? null,
      stats: p.stats ?? null,
      ...(p.text ? { text: short(p.text, 20_000) } : {}),
    }
  })
}

/** What a report link adds to a question row. */
function fromLink(link: ReportLink | undefined, options: string[]) {
  const mc = link?.mc ?? {}
  const opts = (mc.options?.length ? mc.options : options).map((o) => short(o, 4)).slice(0, 8)
  return {
    reportRegions: (link?.reportRegions ?? []).slice(0, 20),
    stateAverage: link?.stateAverage ?? null,
    reportMistakes: (link?.mistakes ?? []).map((m) => short(m, 2000)).slice(0, 20),
    mc: {
      ...(mc.answer ? { answer: short(mc.answer, 4) } : {}),
      ...(opts.length ? { options: opts } : {}),
      ...(mc.pct ? { pct: mc.pct } : {}),
      ...(mc.comment ? { comment: short(mc.comment, 5000) } : {}),
    },
  }
}

function rowFor(
  paper: Paper,
  q: FoundQuestion,
  link: ReportLink | undefined,
): EntityInput<'questions'> {
  const extra = fromLink(link, q.options)
  return {
    subjectId: paper.subjectId as string,
    sourceId: paper.paperSourceId,
    year: paper.year,
    paper: paper.exam,
    section: q.section || null,
    number: q.number,
    label: q.label ? short(q.label, 80) : null,
    marks: q.marks,
    stemMd: short(q.stem.trim(), 200_000) || `Question ${q.number}`,
    parts: mergeParts(q.parts, link?.parts),
    pageRefs: [...new Set(q.regions.map((r) => r.page))],
    regions: q.regions.slice(0, 20),
    qtype: q.qtype,
    tags: ['auto'],
    ...extra,
    mc: q.qtype === 'mc' || extra.mc.answer ? extra.mc : {},
  } as EntityInput<'questions'>
}

const running = new Map<string, Promise<AutoResult>>()

export interface AutoResult {
  /** Questions found on the paper and added. */
  created: number
  /** Questions given their examiner-report details. */
  linked: number
  /** The paper has no readable text (a scan). */
  scanned: boolean
}

/**
 * Finds every question on a paper and boxes it, then reads the examiner report for each one:
 * the multiple-choice answer and how many chose each option, the mark table per part, what the
 * examiners said and wrote as a sample answer, and the state average. Questions the student
 * already marked are kept; any of them without report details get them.
 */
export function autoMarkPaper(paper: Paper, existing: Question[]): Promise<AutoResult> {
  const key = paper.id
  const busy = running.get(key)
  if (busy) return busy
  const job = run(paper, existing).finally(() => running.delete(key))
  running.set(key, job)
  return job
}

async function run(paper: Paper, existing: Question[]): Promise<AutoResult> {
  const result: AutoResult = { created: 0, linked: 0, scanned: false }
  if (!paper.paperSourceId || !paper.subjectId) return result
  const paperId = paper.paperSourceId

  let found: FoundQuestion[] = []
  if (!existing.length) {
    const pages = await withSharedPdf(paperId, pageTexts)
    const chars = pages.reduce((n, p) => n + p.items.length, 0)
    if (chars < 20 * Math.max(1, pages.length / 4)) return { ...result, scanned: true }
    found = findQuestions(pages)
  }

  const keys = existing.length
    ? existing.map((q) => ({ section: q.section ?? '', number: q.number ?? '' }))
    : found
  const links =
    paper.reportSourceId && keys.length
      ? readReport(await withSharedPdf(paper.reportSourceId, pageTexts), keys)
      : new Map<string, ReportLink>()

  for (const q of found) {
    await call('db:create', {
      entity: 'questions',
      values: rowFor(paper, q, links.get(reportKey(q))),
    })
    result.created++
    if (links.has(reportKey(q))) result.linked++
  }

  for (const q of existing) {
    if (q.reportRegions.length) continue
    const link = links.get(reportKey({ section: q.section ?? '', number: q.number ?? '' }))
    if (!link) continue
    const extra = fromLink(link, q.mc.options ?? [])
    await call('db:update', {
      entity: 'questions',
      id: q.id,
      patch: {
        ...extra,
        mc: { ...q.mc, ...extra.mc },
        parts: q.parts.length ? q.parts : mergeParts([], link.parts),
        stateAverage: q.stateAverage ?? extra.stateAverage,
        reportMistakes: q.reportMistakes.length ? q.reportMistakes : extra.reportMistakes,
      },
    })
    result.linked++
  }

  if (result.created || result.linked) changed('questions')
  return result
}
