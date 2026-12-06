// Stage C of the VCAA question bank: for every transcribed multiple-choice question, explains why
// each option is right or wrong (options_md), written once and shared with every account (D-084).
// Uses the official Claude Code CLI with no tools (text only: the stem is already transcribed).
//
// Usage: node scripts/vcaa/stage-c.mjs --link <supabase dir> [--from 2016] [--to 2026]
//          [--model sonnet] [--jobs 3] [--limit N] [--claude <path>] <subject> ...
// Resumable: only questions with a stem, an answer and no options_md yet are sent.
import { execFileSync, spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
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
const BATCH = 8

function query(sql) {
  const file = join(link, `stage-c-${process.pid}.sql`)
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

function promptFor(subject, batch) {
  const items = batch.map((q, i) => ({
    key: `Q${i + 1}`,
    question: q.stem_md,
    correct: q.answer,
    percent_choosing: q.mc_pct ?? undefined,
    examiner_comment: q.report_md ? String(q.report_md).slice(0, 2000) : undefined,
  }))
  return `You are writing study notes for VCE ${subject} students about past VCAA multiple-choice questions.
For each question below, explain every option: why the correct one is right, and for each wrong one the specific misconception or slip that leads a student to pick it. Use the examiner comment and the percentages where they help (say which wrong option was popular).

House style for options_md (Markdown): one short paragraph per option, starting "**A** — " (bold letter, em dash), in option order; the correct option's paragraph starts "**B** — Correct." Use $LaTeX$ for maths and \\ce{} for chemical formulas and equations. Australian spelling. No headings, no preamble, 40–120 words per option.

Questions (JSON):
${JSON.stringify(items, null, 1)}

Reply with only a JSON array, one object per question, and nothing else:
[{"key":"Q1","options_md":"**A** — ...\\n\\n**B** — Correct. ..."}]`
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
        '',
        '--no-session-persistence',
        '--strict-mcp-config',
      ],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    )
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    const timer = setTimeout(() => child.kill('SIGTERM'), 10 * 60_000)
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
  query(
    `update public.vcaa_questions q set options_md = r.options_md, updated_at = now() ` +
      `from jsonb_to_recordset($${tag}$${JSON.stringify(rows)}$${tag}$::jsonb) as r(id uuid, options_md text) ` +
      `where q.id = r.id and q.options_md is null`,
  )
}

async function pool(tasks, size) {
  let next = 0
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < tasks.length) await tasks[next++]()
    }),
  )
}

for (const subject of subjects) {
  let rows = query(
    `select id, year, sitting, exam_no, number, stem_md, answer, mc_pct, report_md from public.vcaa_questions ` +
      `where subject = '${subject.replace(/'/g, "''")}' and qtype = 'mc' and stem_md is not null ` +
      `and answer is not null and options_md is null and year between ${from} and ${to} ` +
      `order by year desc, sitting, exam_no nulls first, number`,
  )
  if (limit) rows = rows.slice(0, limit)
  console.warn(`== ${subject}: ${rows.length} questions to explain`)
  const tasks = []
  let done = 0
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH)
    tasks.push(async () => {
      const label = `${batch[0].year} ${batch[0].sitting} ${batch[0].exam_no ?? '-'} Q${batch[0].number}–${batch.at(-1).number}`
      try {
        const reply = await runClaude(promptFor(subject, batch))
        const out = []
        for (const item of reply) {
          const q = batch[Number(String(item.key).replace(/\D/g, '')) - 1]
          if (!q || typeof item.options_md !== 'string' || item.options_md.length < 40) continue
          out.push({ id: q.id, options_md: item.options_md.slice(0, 20_000) })
        }
        save(out)
        done += out.length
        console.warn(`  ${label}: ${out.length}/${batch.length} saved (${done}/${rows.length})`)
      } catch (err) {
        console.warn(`  ${label}: FAILED ${String(err.message ?? err).slice(0, 200)}`)
      }
    })
  }
  await pool(tasks, jobs)
  console.warn(`== ${subject}: ${done} explained`)
}
