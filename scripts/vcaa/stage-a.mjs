// Stage A of the VCAA question bank: reads every exam PDF of a subject in the shared library, finds
// its questions with src/shared/autopaper.ts (the same text-layer reader the app uses), lays the
// paired examiner report over them, works out a difficulty from the report's statistics, and
// upserts the rows into public.vcaa_questions. No AI. Exam text goes to Supabase only, never git.
//
// Usage (needs a linked Supabase CLI directory):
//   node --experimental-strip-types scripts/vcaa/stage-a.mjs --link <dir> [--from 2016] [--to 2026] <subject> ...
// Files are cached in $ATLAS_VCAA_CACHE (default $TMPDIR/atlas-vcaa). Word reports are turned into
// PDFs with macOS textutil + Electron (scripts/vcaa/html-to-pdf.cjs).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { findQuestions, readReport, reportKey } from '../../src/shared/autopaper.ts'
import { difficultyOf } from './difficulty.mjs'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const at = args.indexOf(name)
  if (at === -1) return fallback
  const [value] = args.splice(at, 2).slice(1)
  return value
}
const link = resolve(opt('--link', '.'))
const from = Number(opt('--from', '2002'))
const to = Number(opt('--to', '2100'))
const subjects = args
const cache = resolve(process.env.ATLAS_VCAA_CACHE ?? join(tmpdir(), 'atlas-vcaa'))
mkdirSync(cache, { recursive: true })
const here = new URL('.', import.meta.url).pathname

const sqlStr = (s) => ((s ?? null) === null ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`)

/** Runs SQL through the linked Supabase CLI and returns the rows. */
function query(sql) {
  const file = join(link, `stage-a-${process.pid}.sql`)
  writeFileSync(file, sql)
  let out
  // The CLI's temporary login role sometimes fails to connect; try again a few times.
  for (let attempt = 1; ; attempt++) {
    try {
      out = execFileSync('supabase', ['db', 'query', '--linked', '-f', file, '-o', 'json'], {
        cwd: link,
        encoding: 'utf8',
        maxBuffer: 256 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      break
    } catch (err) {
      if (attempt >= 4) throw err
      execFileSync('sleep', [String(attempt * 5)])
    }
  }
  const start = out.indexOf('{')
  if (start === -1) return []
  try {
    return JSON.parse(out.slice(start)).rows ?? []
  } catch {
    return []
  }
}

/** A storage object, downloaded once into the cache. */
function fetchObject(path) {
  const local = join(cache, path.replace(/\//g, '__'))
  if (existsSync(local) && statSync(local).size > 1000) return local
  execFileSync(
    'supabase',
    ['storage', 'cp', '--experimental', '--linked', `ss:///vcaa/${path}`, local],
    {
      cwd: link,
      stdio: 'ignore',
    },
  )
  return local
}

/** A Word report as a PDF (textutil keeps its tables), cached beside the original. */
function docxToPdf(local) {
  const pdf = local.replace(/\.docx?$/i, '') + '.converted.pdf'
  if (existsSync(pdf) && statSync(pdf).size > 1000) return pdf
  const html = local + '.html'
  execFileSync('textutil', ['-convert', 'html', '-output', html, local], { stdio: 'ignore' })
  const electron = resolve(here, '../../node_modules/.bin/electron')
  execFileSync(electron, [join(here, 'html-to-pdf.cjs'), html, pdf], {
    stdio: 'ignore',
    timeout: 120_000,
  })
  return pdf
}

/** Every page's text with its position, as src/renderer/features/paper/autoMark.ts reads it. */
async function pageTexts(file) {
  const doc = await getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise
  const pages = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const view = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    const items = []
    for (const item of content.items) {
      if (!('str' in item) || !item.str) continue
      const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = item.transform
      if (Math.abs(b) > 0.01 || Math.abs(c) > 0.01) continue
      items.push({
        str: item.str,
        x: e,
        y: view.height - f,
        w: item.width,
        fs: Math.hypot(c, d) || Math.abs(a),
      })
    }
    pages.push({ page: p, width: view.width, height: view.height, items })
    page.cleanup()
  }
  await doc.cleanup?.()
  return pages
}

/** A page rendered as 8-bit grey at 1 px per point (72 dpi), cached. */
function greyPage(pdf, page) {
  const base = `${pdf}.p${page}`
  const file = `${base}.pgm`
  if (!existsSync(file)) {
    execFileSync('pdftoppm', [
      '-r',
      '72',
      '-gray',
      '-singlefile',
      '-f',
      String(page),
      '-l',
      String(page),
      pdf,
      base,
    ])
  }
  const buf = readFileSync(file)
  // Header: P5\n<w> <h>\n255\n
  const head = buf.subarray(0, 40).toString('latin1').split(/\s+/)
  const w = Number(head[1])
  const h = Number(head[2])
  const start = buf.length - w * h
  return {
    w,
    h,
    at: (x, y) =>
      buf[
        start +
          Math.min(h - 1, Math.max(0, Math.round(y))) * w +
          Math.min(w - 1, Math.max(0, Math.round(x)))
      ],
  }
}

/**
 * Older reports print no answer column: the right option's percentage is shaded. Finds the row's
 * percentages on the report page and picks the one sitting on the darkest background.
 */
function shadedAnswers(pdf, pages, links) {
  for (const link of links.values()) {
    const mc = link.mc
    if (!mc?.pct || mc.answer || !link.reportRegions[0]) continue
    const region = link.reportRegions[0]
    const page = pages[region.page - 1]
    if (!page) continue
    const letters = Object.keys(mc.pct)
    // Regions are fractions of the page.
    const top = region.y * page.height
    const row = page.items
      .filter(
        (it) =>
          /^\d{1,3}$/.test(it.str.trim()) &&
          it.y >= top &&
          it.y <= top + 24 &&
          it.x < page.width * 0.5,
      )
      .sort((a, b) => a.x - b.x)
    // First integer is the question number; then one per option.
    const cells = row.slice(1, 1 + letters.length)
    if (process.env.DEBUG_SHADE)
      console.error(
        'row',
        row.map((it) => `${it.str}@${Math.round(it.x)},${Math.round(it.y)}`).join(' '),
      )
    if (cells.length !== letters.length) continue
    const img = greyPage(pdf, region.page)
    const scale = img.w / page.width
    // The shading is a light-grey box tight around the digits: count light-grey pixels there.
    const shade = cells.map((it) => {
      let grey = 0
      for (let x = it.x - 2; x <= it.x + it.w + 2; x += 0.5)
        for (let y = it.y - it.fs + 1; y <= it.y - 0.5; y += 0.5) {
          const v = img.at(x * scale, y * scale)
          if (v > 170 && v < 250) grey++
        }
      return grey
    })
    const sorted = [...shade].sort((a, b) => b - a)
    if (process.env.DEBUG_SHADE) console.error('shade', shade.join(' '))
    if (sorted[0] < 20 || sorted[0] < 2 * sorted[1]) continue
    const answer = letters[shade.indexOf(sorted[0])]
    mc.answer = answer
    link.stateAverage = mc.pct[answer] ?? link.stateAverage
  }
}

/** The report that goes with an exam: same year, sitting and exam number. */
function reportFor(exam, reports) {
  const same = reports.filter((r) => r.year === exam.year && r.sitting === exam.sitting)
  const exact = same.filter((r) => r.exam_no === exam.exam_no)
  const pool = exact.length
    ? exact
    : same.filter((r) => (r.exam_no ?? null) === null || (exam.exam_no ?? null) === null)
  // Prefer the PDF, then the Word copy.
  return pool.find((r) => r.pdf_path) ?? pool[0] ?? null
}

function reportText(link) {
  if (!link) return null
  const bits = []
  if (link.mc?.comment) bits.push(link.mc.comment)
  for (const p of link.parts) if (p.text) bits.push(p.part ? `**${p.part}**\n\n${p.text}` : p.text)
  const text = bits.join('\n\n').trim()
  return text ? text.slice(0, 60_000) : null
}

function rowFor(exam, report, q, link) {
  const mc = link?.mc ?? {}
  const parts = (link?.parts?.length ? link.parts : q.parts).map((p) => {
    const own = q.parts.find((x) => x.part === p.part)
    const part = { part: p.part, marks: p.marks ?? own?.marks ?? null, stats: p.stats ?? null }
    const pd = difficultyOf({ qtype: 'written', parts: [part] })
    return { ...part, score: pd.score, difficulty: pd.difficulty }
  })
  const d = difficultyOf({ qtype: q.qtype, answer: mc.answer, pct: mc.pct, parts })
  return {
    doc_id: exam.id,
    report_id: report?.id ?? null,
    subject: exam.subject,
    year: exam.year,
    sitting: exam.sitting,
    exam_no: exam.exam_no,
    section: q.section ?? '',
    number: q.number,
    label: q.label,
    qtype: q.qtype,
    marks: q.marks,
    stem: q.stem.trim().slice(0, 100_000),
    options: q.options,
    parts,
    regions: q.regions.slice(0, 20),
    answer: mc.answer ?? null,
    mc_pct: mc.pct ?? null,
    report_md: reportText(link),
    mistakes: link?.mistakes ?? [],
    average: d.average,
    full_pct: d.fullPct,
    score: d.score,
    difficulty: d.difficulty,
    difficulty_source: d.difficulty ? 'report' : null,
  }
}

const COLUMNS = [
  'doc_id',
  'report_id',
  'subject',
  'year',
  'sitting',
  'exam_no',
  'section',
  'number',
  'label',
  'qtype',
  'marks',
  'stem',
  'options',
  'parts',
  'regions',
  'answer',
  'mc_pct',
  'report_md',
  'mistakes',
  'average',
  'full_pct',
  'score',
  'difficulty',
  'difficulty_source',
]

function upsert(rows) {
  if (!rows.length) return
  const tag = `j${Math.random().toString(36).slice(2, 10)}`
  const json = JSON.stringify(rows)
  // Stage A never touches stage B's columns (stem_md, sample_md, topics, ai_model).
  const update = COLUMNS.filter((c) => !['doc_id', 'section', 'number'].includes(c))
    .map((c) =>
      c === 'difficulty' || c === 'difficulty_source'
        ? `${c} = case when excluded.difficulty is null and vcaa_questions.difficulty_source = 'ai' then vcaa_questions.${c} else excluded.${c} end`
        : `${c} = excluded.${c}`,
    )
    .concat('updated_at = now()')
    .join(', ')
  query(
    `insert into public.vcaa_questions (${COLUMNS.join(', ')})\n` +
      `select ${COLUMNS.join(', ')} from jsonb_populate_recordset(null::public.vcaa_questions, $${tag}$${json}$${tag}$::jsonb)\n` +
      `on conflict (doc_id, section, number) do update set ${update};`,
  )
}

for (const subject of subjects) {
  const docs = query(
    `select id, subject, kind, year, sitting, exam_no, storage_path, pdf_path, mime from public.vcaa_documents ` +
      `where subject = ${sqlStr(subject)} and kind in ('exam', 'report') and year between ${from} and ${to} ` +
      `order by year desc, sitting, exam_no nulls last;`,
  )
  const exams = docs.filter((d) => d.kind === 'exam' && d.pdf_path)
  const reports = docs.filter((d) => d.kind === 'report')
  console.warn(`== ${subject}: ${exams.length} exams, ${reports.length} reports (${from}–${to})`)
  let total = 0
  for (const exam of exams) {
    const tagLine = `${exam.year} ${exam.sitting} exam ${exam.exam_no ?? '-'}`
    try {
      const pages = await pageTexts(fetchObject(exam.pdf_path))
      const chars = pages.reduce((n, p) => n + p.items.length, 0)
      if (chars < 20 * Math.max(1, pages.length / 4)) {
        console.warn(`  ${tagLine}: scanned, no text layer`)
        continue
      }
      const found = findQuestions(pages)
      const report = reportFor(exam, reports)
      let links = new Map()
      if (report) {
        try {
          const local = fetchObject(report.pdf_path ?? report.storage_path)
          const file = report.pdf_path ? local : docxToPdf(local)
          const reportPages = await pageTexts(file)
          links = readReport(reportPages, found)
          shadedAnswers(file, reportPages, links)
        } catch (err) {
          console.warn(
            `  ${tagLine}: report unreadable (${String(err.message ?? err).slice(0, 80)})`,
          )
        }
      }
      // A duplicate key (rare mis-detections) would break the batch: keep the first.
      const seen = new Set()
      const rows = []
      for (const q of found) {
        const key = `${q.section ?? ''}|${q.number}`
        if (seen.has(key)) continue
        seen.add(key)
        rows.push(rowFor(exam, report, q, links.get(reportKey(q))))
      }
      upsert(rows)
      total += rows.length
      const rated = rows.filter((r) => r.difficulty).length
      console.warn(
        `  ${tagLine}: ${rows.length} questions, ${links.size} in report, ${rated} rated`,
      )
    } catch (err) {
      console.warn(`  ${tagLine}: FAILED ${String(err.message ?? err).slice(0, 160)}`)
    }
  }
  console.warn(`== ${subject}: ${total} questions`)
}
