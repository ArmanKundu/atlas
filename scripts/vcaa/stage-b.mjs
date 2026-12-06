// Stage B of the VCAA question bank: rewrites each stage-A question as clean Markdown with LaTeX,
// tags it with the subject's study-design topics and skill keywords, and adds a full-mark sample
// response. Uses the official Claude Code CLI (the user's own sign-in; no tokens are read here),
// which looks at the rendered exam pages so maths, chemistry and tables come out right.
//
// Usage: node scripts/vcaa/stage-b.mjs --link <supabase dir> [--from 2016] [--to 2026]
//          [--model sonnet] [--jobs 3] [--limit N] <subject> ...
// Resumable: only questions without stem_md are sent. Needs pdftoppm (poppler).
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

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
const model = opt('--model', 'sonnet')
const jobs = Number(opt('--jobs', '3'))
const limit = Number(opt('--limit', '0'))
const claude = opt('--claude', 'claude')
const subjects = args
const cache = resolve(process.env.ATLAS_VCAA_CACHE ?? join(tmpdir(), 'atlas-vcaa'))
mkdirSync(cache, { recursive: true })

const sqlStr = (s) => ((s ?? null) === null ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`)

function query(sql) {
  const file = join(link, `stage-b-${process.pid}.sql`)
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
  return start === -1 ? [] : (JSON.parse(out.slice(start)).rows ?? [])
}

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

/** PNGs of the given pages, rendered once. */
function pagesOf(pdf, docId, pages) {
  const dir = join(cache, 'pages', docId)
  mkdirSync(dir, { recursive: true })
  return pages.map((p) => {
    const want = join(dir, `p-${p}.png`)
    if (!existsSync(want)) {
      execFileSync('pdftoppm', [
        '-r',
        '110',
        '-png',
        '-f',
        String(p),
        '-l',
        String(p),
        pdf,
        join(dir, 'tmp'),
      ])
      const made = readdirSync(dir).find((f) => f.startsWith('tmp'))
      if (made) execFileSync('mv', [join(dir, made), want])
    }
    return want
  })
}

function topicTitles(subject) {
  const [row] = query(`select areas from public.vcaa_topics where subject = ${sqlStr(subject)};`)
  const titles = []
  for (const area of row?.areas ?? []) {
    if (!/3|4/.test(String(area.unit ?? ''))) continue
    for (const t of area.topics ?? [])
      if (t.title && !titles.includes(t.title)) titles.push(t.title)
  }
  return titles
}

const STYLE = `House style for stem_md (Markdown):
- Transcribe the whole question faithfully from the page images: the stimulus, every part and every option. Do not add the "Question N (x marks)" heading.
- Maths in $...$ or $$...$$ (LaTeX). Chemistry formulas and equations in $\\ce{...}$, units with $\\pu{...}$ where natural.
- Multiple-choice options each as its own paragraph (blank line between them) as "**A.** text".
- Parts as "**a.** text (2 marks)" and sub-parts as "**i.** text (1 mark)", each starting a new paragraph.
- Tables as Markdown tables. A diagram, graph or image you cannot reproduce in text: "[Diagram: one-sentence description of what it shows, with any labelled values]".
- Leave out answer lines, page furniture, "do not write in this area" strips and copyright lines.
sample_md: a full-mark response a top student could write in the exam, part by part ("**a.** ..."), concise, with working for calculations. Use the examiner report's answer or published response when given; otherwise write one that meets VCAA's expectations. For multiple choice: "**B** — one or two sentences on why".`

function promptFor(subject, titles, batch, images) {
  const qs = batch.map((q, i) => ({
    key: `Q${i + 1}`,
    section: q.section,
    number: q.number,
    marks: q.marks,
    type: q.qtype,
    pages: [...new Set(q.regions.map((r) => r.page))],
    raw_text: q.stem.slice(0, 4000),
    answer: q.answer,
    ...(q.qtype === 'mc' && !q.answer ? { needs_answer: true } : {}),
    ...(!q.difficulty && !(q.qtype === 'mc' && q.mc_pct) ? { needs_difficulty: true } : {}),
    examiner_report: (q.report_md ?? '').slice(0, 5000),
  }))
  return `You are transcribing questions from a VCAA ${subject.replace(/-/g, ' ')} exam (${batch[0].year}${batch[0].sitting === 'nht' ? ', NHT' : ''}) into a searchable question bank.

First use the Read tool to view each of these page images:
${images.map((p) => `- ${p}`).join('\n')}

The questions (raw_text is the PDF text layer, which loses subscripts, symbols and layout; trust the images):
${JSON.stringify(qs, null, 1)}

${STYLE}

topics: 1-3 titles copied exactly from this study-design list: ${JSON.stringify(titles)}
answer (only where needs_answer is true): the correct option letter.
difficulty (only where needs_difficulty is true): your estimate for a typical VCE cohort: "easy" (most students get full marks; must be able to do), "medium" (what students should expect), or "hard" (genuinely hard; few get full marks).
keywords: 2-5 short lowercase skill words a student might search for (e.g. "integration", "equilibrium", "titration", "probability", "depreciation").

Reply with only a JSON array, one object per question, in this shape, and nothing else:
[{"key":"Q1","stem_md":"...","sample_md":"...","topics":["..."],"keywords":["..."],"answer":"B","difficulty":"medium"}]`
}

function runClaude(prompt) {
  return new Promise((ok, fail) => {
    const child = spawn(
      claude,
      [
        '-p',
        '--model',
        model,
        '--output-format',
        'json',
        '--tools',
        'Read',
        '--allowedTools',
        'Read',
        '--add-dir',
        cache,
        '--no-session-persistence',
        '--strict-mcp-config',
      ],
      { cwd: cache, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    const timer = setTimeout(() => child.kill('SIGTERM'), 15 * 60_000)
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code) return fail(new Error(`claude exited ${code}: ${err.slice(0, 200)}`))
      try {
        const text = JSON.parse(out).result ?? ''
        const start = text.indexOf('[')
        const end = text.lastIndexOf(']')
        ok(JSON.parse(text.slice(start, end + 1)))
      } catch (e) {
        fail(new Error(`unreadable reply: ${String(e.message).slice(0, 120)}`))
      }
    })
    child.stdin.end(prompt)
  })
}

function save(rows) {
  if (!rows.length) return
  const tag = `j${Math.random().toString(36).slice(2, 10)}`
  // A multiple-choice answer found here turns the report's percentages into a difficulty (the
  // same formula as stage A: % correct); with no statistics at all, the model's estimate is kept
  // and marked 'ai'.
  const pick = `coalesce(q.answer, r.answer)`
  const pct = `(q.mc_pct ->> ${pick})::numeric`
  query(
    `update public.vcaa_questions q set stem_md = r.stem_md, sample_md = r.sample_md, topics = r.topics, ` +
      `keywords = r.keywords, ai_model = ${sqlStr(model)}, transcribed_at = now(), updated_at = now(), ` +
      `answer = case when q.qtype = 'mc' then ${pick} else q.answer end, ` +
      `score = case when q.difficulty is null and ${pct} is not null then ${pct} else q.score end, ` +
      `difficulty = case when q.difficulty is not null and q.difficulty_source = 'report' then q.difficulty ` +
      `when ${pct} is not null then (case when ${pct} >= 70 then 'easy' when ${pct} < 40 then 'hard' else 'medium' end) ` +
      `when r.difficulty in ('easy', 'medium', 'hard') then r.difficulty else q.difficulty end, ` +
      `difficulty_source = case when q.difficulty is not null and q.difficulty_source = 'report' then 'report' ` +
      `when ${pct} is not null then 'report' when r.difficulty in ('easy', 'medium', 'hard') then 'ai' else q.difficulty_source end ` +
      `from jsonb_to_recordset($${tag}$${JSON.stringify(rows)}$${tag}$::jsonb) ` +
      `as r(id uuid, stem_md text, sample_md text, topics text[], keywords text[], answer text, difficulty text) where q.id = r.id;`,
  )
}

/** Splits an exam's questions into batches of at most 6 questions over at most 6 pages. */
function batches(questions) {
  const out = []
  let cur = []
  let pages = new Set()
  for (const q of questions) {
    const qp = q.regions.map((r) => r.page)
    const next = new Set([...pages, ...qp])
    if (cur.length && (cur.length >= 6 || next.size > 6)) {
      out.push(cur)
      cur = []
      pages = new Set()
    }
    cur.push(q)
    for (const p of qp) pages.add(p)
  }
  if (cur.length) out.push(cur)
  return out
}

async function pool(tasks, n) {
  let i = 0
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < tasks.length) await tasks[i++]()
    }),
  )
}

for (const subject of subjects) {
  const titles = topicTitles(subject)
  const rows = query(
    `select q.id, q.doc_id, q.year, q.sitting, q.exam_no, q.section, q.number, q.marks, q.qtype, q.stem, ` +
      `q.regions, q.answer, q.mc_pct, q.difficulty, left(q.report_md, 5000) as report_md, d.pdf_path from public.vcaa_questions q ` +
      `join public.vcaa_documents d on d.id = q.doc_id where q.subject = ${sqlStr(subject)} and q.stem_md is null ` +
      `and q.year between ${from} and ${to} order by q.year desc, q.sitting, q.exam_no nulls last, q.section, ` +
      `nullif(regexp_replace(q.number, '\\D', '', 'g'), '')::int nulls last${limit ? ` limit ${limit}` : ''};`,
  )
  console.warn(`== ${subject}: ${rows.length} questions to transcribe, ${titles.length} topics`)
  const byDoc = new Map()
  for (const r of rows) byDoc.set(r.doc_id, [...(byDoc.get(r.doc_id) ?? []), r])
  const tasks = []
  let done = 0
  for (const [docId, qs] of byDoc) {
    for (const batch of batches(qs)) {
      tasks.push(async () => {
        const label = `${batch[0].year} ${batch[0].sitting} ${batch[0].exam_no ?? '-'} ${batch[0].section}${batch[0].number}–${batch.at(-1).section}${batch.at(-1).number}`
        try {
          const pdf = fetchObject(batch[0].pdf_path)
          const pages = [...new Set(batch.flatMap((q) => q.regions.map((r) => r.page)))].sort(
            (a, b) => a - b,
          )
          const images = pagesOf(pdf, docId, pages)
          const reply = await runClaude(promptFor(subject, titles, batch, images))
          const out = []
          for (const item of reply) {
            const q = batch[Number(String(item.key).replace(/\D/g, '')) - 1]
            if (!q || typeof item.stem_md !== 'string' || !item.stem_md.trim()) continue
            out.push({
              id: q.id,
              stem_md: item.stem_md.slice(0, 100_000),
              sample_md:
                typeof item.sample_md === 'string' ? item.sample_md.slice(0, 50_000) : null,
              topics: (Array.isArray(item.topics) ? item.topics : [])
                .filter((t) => titles.includes(t))
                .slice(0, 3),
              answer: /^[A-E]$/.test(String(item.answer ?? '')) ? item.answer : null,
              difficulty: ['easy', 'medium', 'hard'].includes(item.difficulty)
                ? item.difficulty
                : null,
              keywords: (Array.isArray(item.keywords) ? item.keywords : [])
                .map((k) => String(k).toLowerCase().slice(0, 40))
                .slice(0, 6),
            })
          }
          save(out)
          done += out.length
          console.warn(`  ${label}: ${out.length}/${batch.length} saved (${done}/${rows.length})`)
        } catch (err) {
          console.warn(`  ${label}: FAILED ${String(err.message ?? err).slice(0, 200)}`)
        }
      })
    }
  }
  await pool(tasks, jobs)
  console.warn(`== ${subject}: ${done} transcribed`)
}
