import { execFile } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  findQuestions,
  pageTextFromLines,
  type OcrLine,
  type OcrPage,
} from '@shared/question-finder'
import type { Region } from '@shared/models'
import type { Database } from './db/database'
import type { Logger } from './log'

/**
 * Reads the text of PDF pages with Apple's Vision framework (on-device, no AI tokens, nothing
 * to install): JavaScript for Automation can call PDFKit and Vision directly. Prints JSON:
 * { count, pages: [{ n, lines: [[text, x, y, w, h], …] }] } with y measured top-down.
 */
const SCRIPT = `ObjC.import('Vision'); ObjC.import('PDFKit'); ObjC.import('AppKit')
function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]))
  if (!doc || doc.isNil()) return JSON.stringify({ error: 'open' })
  const count = doc.pageCount
  const from = Math.max(1, Number(argv[1]) || 1), to = Math.min(count, Number(argv[2]) || count)
  const pages = []
  for (let n = from; n <= to; n++) {
    const page = doc.pageAtIndex(n - 1)
    const box = page.boundsForBox($.kPDFDisplayBoxMediaBox)
    const scale = 1600 / Math.max(1, box.size.width)
    const img = page.thumbnailOfSizeForBox($.NSMakeSize(box.size.width * scale, box.size.height * scale), $.kPDFDisplayBoxMediaBox)
    const req = $.VNRecognizeTextRequest.alloc.init
    req.recognitionLevel = $.VNRequestTextRecognitionLevelAccurate
    req.usesLanguageCorrection = true
    const handler = $.VNImageRequestHandler.alloc.initWithDataOptions(img.TIFFRepresentation, $.NSDictionary.dictionary)
    handler.performRequestsError($.NSArray.arrayWithObject(req), null)
    const lines = []
    const res = req.results
    for (let i = 0; i < res.count; i++) {
      const r = res.objectAtIndex(i)
      const b = r.boundingBox
      lines.push([r.topCandidates(1).objectAtIndex(0).string.js, +b.origin.x.toFixed(4), +(1 - b.origin.y - b.size.height).toFixed(4), +b.size.width.toFixed(4), +b.size.height.toFixed(4)])
    }
    pages.push({ n, lines })
  }
  return JSON.stringify({ count, pages })
}
`

const CHUNK = 8
const POLL_MS = 45_000

let scriptPath: Promise<string> | null = null
function script(): Promise<string> {
  scriptPath ??= (async () => {
    const path = join(tmpdir(), `atlas-ocr-${process.pid}.js`)
    await writeFile(path, SCRIPT)
    return path
  })()
  return scriptPath
}

/** OCRs pages `from`..`to` (1-based) of a PDF. macOS only. */
export async function ocrPdf(pdf: string, from: number, to: number): Promise<OcrPage[]> {
  const file = await script()
  const out = await new Promise<string>((done, fail) => {
    execFile(
      'osascript',
      ['-l', 'JavaScript', file, pdf, String(from), String(to)],
      { timeout: 30_000 + (to - from + 1) * 20_000, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout) => (error ? fail(error) : done(stdout)),
    )
  })
  const parsed = JSON.parse(out) as { error?: string; pages?: OcrPage[] }
  if (parsed.error || !parsed.pages) throw new Error(`OCR could not open the PDF (${parsed.error})`)
  return parsed.pages.map((p) => ({
    n: Number(p.n),
    lines: (p.lines ?? []).filter(
      (l): l is OcrLine => Array.isArray(l) && typeof l[0] === 'string' && l.length === 5,
    ),
  }))
}

/** Consecutive runs of page numbers, at most `size` long: [1,2,3,7] → [[1,3],[7,7]]. */
export function pageRuns(numbers: number[], size = CHUNK): [number, number][] {
  const runs: [number, number][] = []
  for (const n of [...numbers].sort((a, b) => a - b)) {
    const last = runs.at(-1)
    if (last && n === last[1] + 1 && n - last[0] < size) last[1] = n
    else runs.push([n, n])
  }
  return runs
}

export interface OcrDeps {
  profile: () => { db: Database; filesDir: string } | null
  log: Logger
  /** Pages or questions of a source changed. */
  onChanged: (sourceId: string) => void
}

/**
 * Picture-only PDFs (GoodNotes exports like the Contour booklets, scans) have almost no text,
 * so search finds nothing and questions cannot be read. This queue OCRs them one at a time in
 * the background, saves the text as their pages (search then works), and adds the questions
 * it finds ("Question 3 (2 marks)" … up to the next block) to the paper (D-090).
 */
export class OcrQueue {
  private busy = false
  private timer: ReturnType<typeof setInterval> | null = null
  private failed = new Set<string>()

  constructor(private readonly deps: OcrDeps) {}

  start(): void {
    if (process.platform !== 'darwin' || this.timer) return
    setTimeout(() => void this.kick(), 15_000).unref?.()
    this.timer = setInterval(() => void this.kick(), POLL_MS)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** Sources whose pages are thin on text and not OCR'd yet; linked (Drive) files first. */
  private next(db: Database): { id: string; filePath: string; subjectId: string | null } | null {
    const rows = db.all(
      `SELECT s.id, s.file_path, s.subject_id FROM sources s
       WHERE s.deleted_at IS NULL AND s.mime = 'application/pdf' AND s.ingest_status = 'ready'
         AND s.page_count BETWEEN 1 AND 400 AND s.file_path IS NOT NULL
         AND EXISTS (SELECT 1 FROM pages p WHERE p.source_id = s.id AND COALESCE(p.ocr, 0) = 0)
         AND (SELECT AVG(LENGTH(REPLACE(REPLACE(p.text, ' ', ''), char(10), '')))
              FROM pages p WHERE p.source_id = s.id) < 120
       ORDER BY (s.link_id IS NULL), s.created_at DESC
       LIMIT 50`,
    )
    const row = rows.find((r) => !this.failed.has(String(r['id'])))
    return row
      ? {
          id: String(row['id']),
          filePath: String(row['file_path']),
          subjectId: row['subject_id'] ? String(row['subject_id']) : null,
        }
      : null
  }

  async kick(): Promise<void> {
    if (this.busy) return
    this.busy = true
    try {
      for (;;) {
        const p = this.deps.profile()
        if (!p) return
        const source = this.next(p.db)
        if (!source) return
        try {
          await this.run(p.db, join(p.filesDir, source.filePath), source)
        } catch (error) {
          this.failed.add(source.id)
          this.deps.log.warn('ocr failed', { error: String(error) })
        }
      }
    } finally {
      this.busy = false
    }
  }

  private async run(
    db: Database,
    pdf: string,
    source: { id: string; subjectId: string | null },
  ): Promise<void> {
    const todo = db
      .all(
        'SELECT number FROM pages WHERE source_id = ? AND COALESCE(ocr, 0) = 0 ORDER BY number',
        source.id,
      )
      .map((r) => Number(r['number']))
    let found = 0
    for (const [from, to] of pageRuns(todo)) {
      const pages = await ocrPdf(pdf, from, to)
      // The profile was switched or closed while Vision was busy: stop, pick up later.
      if (this.deps.profile()?.db !== db) return
      found += this.save(db, source, pages)
      this.deps.onChanged(source.id)
    }
    this.deps.log.info('ocr finished', { pages: todo.length, questions: found })
  }

  /** Stores the OCR text of some pages and adds questions on pages that have none yet. */
  private save(
    db: Database,
    source: { id: string; subjectId: string | null },
    pages: OcrPage[],
  ): number {
    const marked = new Set<number>()
    for (const q of db.all(
      'SELECT regions FROM questions WHERE source_id = ? AND deleted_at IS NULL',
      source.id,
    )) {
      try {
        for (const r of JSON.parse(String(q['regions'] ?? '[]')) as Region[]) marked.add(r.page)
      } catch {
        // A row with unreadable regions just does not block anything.
      }
    }
    const fresh = findQuestions(pages).filter((q) => !marked.has(q.page))
    db.tx(() => {
      for (const page of pages) {
        const text = pageTextFromLines(page.lines)
        const row = db.one(
          'SELECT text FROM pages WHERE source_id = ? AND number = ?',
          source.id,
          page.n,
        )
        const own = String(row?.['text'] ?? '').replace(/\s+/g, '').length
        if (!row) db.insert('pages', { sourceId: source.id, number: page.n, text, ocr: true })
        else if (text.replace(/\s+/g, '').length > own)
          db.run(
            'UPDATE pages SET text = ?, ocr = 1, updated_at = ? WHERE source_id = ? AND number = ?',
            text,
            Date.now(),
            source.id,
            page.n,
          )
        else
          db.run(
            'UPDATE pages SET ocr = 1, updated_at = ? WHERE source_id = ? AND number = ?',
            Date.now(),
            source.id,
            page.n,
          )
      }
      if (!source.subjectId) return
      for (const q of fresh) {
        db.insert('questions', {
          subjectId: source.subjectId,
          sourceId: source.id,
          number: q.number,
          marks: q.marks,
          stemMd: q.text,
          pageRefs: [q.page],
          regions: [q.region],
        })
      }
    })
    return source.subjectId ? fresh.length : 0
  }
}
