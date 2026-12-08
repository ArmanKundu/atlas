import { existsSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { AtlasError } from '@shared/errors'
import {
  type BoardCampaign,
  type BoardCampaignInput,
  type BoardExam,
  type BoardJob,
  type BoardKind,
  type BoardStatus,
  boardExamLabel,
  pageBatches,
  questionOrder,
  replyArray,
} from '@shared/board'
import { classifyCliFailure, findBinary, runCli } from './ai/adapters/cli-runner'
import { AiError } from './ai/errors'
import type { Logger } from './log'

/**
 * Tasks (D-092): runs board work on this computer with the user's own Claude Code sign-in. One
 * exam at a time is claimed (so two friends never do the same paper), its questions are sent in
 * small batches, and the results are saved through database functions that only fill empty
 * fields. It lives in the main process, so it keeps going while the window is closed and Atlas
 * sits in the menu bar. A Claude usage limit pauses it and it retries every 15 minutes; the queue
 * is saved, so after a quit it comes back paused with a Resume button.
 *
 * Atlas never sees the Claude credentials: it only starts the official `claude` binary.
 */
const MODEL = 'sonnet'
const PARALLEL = 2
const RETRY_MS = 15 * 60_000
const LOG_LINES = 40

type Row = Record<string, unknown>

interface Claimed {
  docId: string
  pdfPath: string
  kind: BoardKind
  subject: string
  title: string
}

interface Question {
  id: string
  year: number
  sitting: string
  section: string | null
  number: string | null
  marks: number | null
  qtype: string
  stem: string
  stemMd: string | null
  pages: number[]
  answer: string | null
  mcPct: unknown
  difficulty: string | null
  reportMd: string | null
}

const STYLE = `House style for stem_md (Markdown):
- Transcribe the whole question faithfully from the exam pages: the stimulus, every part and every option. Do not add the "Question N (x marks)" heading.
- Maths in $...$ or $$...$$ (LaTeX). Chemistry formulas and equations in $\\ce{...}$, units with $\\pu{...}$ where natural.
- Multiple-choice options each as its own paragraph (blank line between them) as "**A.** text".
- Parts as "**a.** text (2 marks)" and sub-parts as "**i.** text (1 mark)", each starting a new paragraph.
- Tables as Markdown tables. A diagram, graph or image you cannot reproduce in text: "[Diagram: one-sentence description of what it shows, with any labelled values]".
- Leave out answer lines, page furniture, "do not write in this area" strips and copyright lines.
sample_md: a full-mark response a top student could write in the exam, part by part ("**a.** ..."), concise, with working for calculations. Use the examiner report's answer or published response when given; otherwise write one that meets VCAA's expectations. For multiple choice: "**B** — one or two sentences on why".`

function transcribePrompt(
  subject: string,
  titles: string[],
  pdf: string,
  batch: Question[],
): string {
  const pages = [...new Set(batch.flatMap((q) => q.pages))].sort((a, b) => a - b)
  const first = batch[0] ?? { year: 0, sitting: '' }
  const qs = batch.map((q, i) => ({
    key: `Q${i + 1}`,
    section: q.section,
    number: q.number,
    marks: q.marks,
    type: q.qtype,
    pages: q.pages,
    raw_text: q.stem.slice(0, 4000),
    answer: q.answer,
    ...(q.qtype === 'mc' && !q.answer ? { needs_answer: true } : {}),
    ...(!q.difficulty && !(q.qtype === 'mc' && q.mcPct) ? { needs_difficulty: true } : {}),
    examiner_report: (q.reportMd ?? '').slice(0, 5000),
  }))
  const range = pages.length ? `${pages[0]}-${pages[pages.length - 1]}` : '1'
  return `You are transcribing questions from a VCAA ${subject.replace(/-/g, ' ')} exam (${first.year}${first.sitting === 'nht' ? ', NHT' : ''}) into a searchable question bank.

First use the Read tool to view pages ${range} of this PDF (pass pages: "${range}"):
${pdf}

The questions (raw_text is the PDF text layer, which loses subscripts, symbols and layout; trust the pages):
${JSON.stringify(qs, null, 1)}

${STYLE}

topics: 1-3 titles copied exactly from this study-design list: ${JSON.stringify(titles)}
answer (only where needs_answer is true): the correct option letter.
difficulty (only where needs_difficulty is true): your estimate for a typical VCE cohort: "easy" (most students get full marks), "medium" (what students should expect), or "hard" (few get full marks).
keywords: 2-5 short lowercase skill words a student might search for (e.g. "integration", "equilibrium", "titration").

Reply with only a JSON array, one object per question, in this shape, and nothing else:
[{"key":"Q1","stem_md":"...","sample_md":"...","topics":["..."],"keywords":["..."],"answer":"B","difficulty":"medium"}]`
}

function explainPrompt(subject: string, batch: Question[]): string {
  const items = batch.map((q, i) => ({
    key: `Q${i + 1}`,
    question: q.stemMd,
    correct: q.answer,
    percent_choosing: q.mcPct ?? undefined,
    examiner_comment: q.reportMd ? q.reportMd.slice(0, 2000) : undefined,
  }))
  return `You are writing study notes for VCE ${subject.replace(/-/g, ' ')} students about past VCAA multiple-choice questions.
For each question below, explain every option: why the correct one is right, and for each wrong one the specific misconception or slip that leads a student to pick it. Use the examiner comment and the percentages where they help (say which wrong option was popular).

House style for options_md (Markdown): one short paragraph per option, starting "**A** — " (bold letter, em dash), in option order; the correct option's paragraph starts "**B** — Correct." Use $LaTeX$ for maths and \\ce{} for chemical formulas and equations. Australian spelling. No headings, no preamble, 40–120 words per option.

Questions (JSON):
${JSON.stringify(items, null, 1)}

Reply with only a JSON array, one object per question, and nothing else:
[{"key":"Q1","options_md":"**A** — ...\\n\\n**B** — Correct. ..."}]`
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v) || 0)

export class BoardRunner {
  private queue: BoardJob[] = []
  private state: BoardStatus['state'] = 'idle'
  private current: BoardStatus['current'] = null
  private waitingUntil: number | null = null
  private saved = 0
  private failed = 0
  private log: string[] = []
  private abort: AbortController | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  private loop: Promise<void> | null = null
  private topicCache = new Map<string, string[]>()

  constructor(
    private readonly deps: {
      client: () => SupabaseClient
      isAdmin: () => Promise<boolean>
      dataDir: () => string
      log: Logger
      onChange: () => void
    },
  ) {}

  private get queueFile(): string {
    return join(this.deps.dataDir(), 'board-queue.json')
  }
  private get cacheDir(): string {
    return join(this.deps.dataDir(), 'board-cache')
  }

  /** Brings back a queue left from the last run, paused. */
  async restore(): Promise<void> {
    try {
      const saved: unknown = JSON.parse(await readFile(this.queueFile, 'utf8'))
      if (Array.isArray(saved) && saved.length) {
        this.queue = saved.filter(
          (j): j is BoardJob =>
            typeof j === 'object' && j !== null && typeof (j as BoardJob).campaignId === 'string',
        )
        if (this.queue.length) this.state = 'paused'
      }
    } catch {
      // nothing saved
    }
  }

  private async persist(): Promise<void> {
    await mkdir(this.deps.dataDir(), { recursive: true })
    await writeFile(this.queueFile, JSON.stringify(this.queue)).catch(() => undefined)
  }

  private note(line: string): void {
    const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    this.log = [...this.log, `${time}  ${line}`].slice(-LOG_LINES)
    this.deps.onChange()
  }

  status(): BoardStatus {
    return {
      state: this.state,
      current: this.current,
      queue: this.queue,
      waitingUntil: this.waitingUntil,
      saved: this.saved,
      failed: this.failed,
      log: this.log,
    }
  }

  /* ---------- Board reads ---------- */

  private async rpc<T>(name: string, args: Row = {}): Promise<T> {
    const { data, error } = await this.deps.client().rpc(name, args)
    if (error)
      throw new AtlasError('unavailable', error.message || 'The board could not be reached.')
    return data as T
  }

  async overview(): Promise<BoardCampaign[]> {
    const rows = await this.rpc<Row[]>('board_overview')
    return (rows ?? []).map((r) => ({
      id: String(r['id']),
      kind: r['kind'] === 'explain' ? 'explain' : 'transcribe',
      subject: String(r['subject']),
      yearFrom: num(r['year_from']),
      yearTo: num(r['year_to']),
      note: str(r['note']) ?? '',
      open: Boolean(r['open']),
      sort: num(r['sort']),
      total: num(r['total']),
      pending: num(r['pending']),
      exams: num(r['exams']),
      examsLeft: num(r['exams_left']),
      claimed: num(r['claimed']),
    }))
  }

  async exams(campaignId: string): Promise<BoardExam[]> {
    const rows = await this.rpc<Row[]>('board_exams', { p_campaign: campaignId })
    return (rows ?? []).map((r) => ({
      docId: String(r['doc_id']),
      year: num(r['year']),
      sitting: str(r['sitting']) ?? 'nov',
      examNo: r['exam_no'] === null || r['exam_no'] === undefined ? null : num(r['exam_no']),
      title: str(r['title']) ?? '',
      total: num(r['total']),
      pending: num(r['pending']),
      claimed: Boolean(r['claimed']),
    }))
  }

  /* ---------- Admin ---------- */

  private async admin(): Promise<void> {
    if (!(await this.deps.isAdmin()))
      throw new AtlasError('forbidden', 'Only the admin can change the board.')
  }

  async saveCampaign(input: BoardCampaignInput): Promise<void> {
    await this.admin()
    const row = {
      kind: input.kind,
      subject: input.subject,
      year_from: Math.min(input.yearFrom, input.yearTo),
      year_to: Math.max(input.yearFrom, input.yearTo),
      note: input.note.trim(),
      open: input.open,
      sort: input.sort,
    }
    const table = this.deps.client().from('board_campaigns')
    const { error } = input.id
      ? await table.update(row).eq('id', input.id)
      : await table.insert(row)
    if (error) {
      throw new AtlasError(
        error.code === '23505' ? 'conflict' : 'bad_request',
        error.code === '23505'
          ? 'There is already a task for that subject and years.'
          : 'Could not save that task.',
      )
    }
  }

  async deleteCampaign(id: string): Promise<void> {
    await this.admin()
    const { error } = await this.deps.client().from('board_campaigns').delete().eq('id', id)
    if (error) throw new AtlasError('unavailable', 'Could not delete that task.')
  }

  /* ---------- Running ---------- */

  /** Adds work to the queue (skipping exact repeats) and starts if idle. */
  async start(jobs: BoardJob[]): Promise<void> {
    for (const job of jobs) {
      if (!this.queue.some((q) => q.campaignId === job.campaignId && q.docId === job.docId))
        this.queue.push(job)
    }
    await this.persist()
    this.resume()
  }

  resume(): void {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    this.waitingUntil = null
    if (this.loop || !this.queue.length) {
      this.deps.onChange()
      return
    }
    this.state = 'running'
    this.deps.onChange()
    this.loop = this.drain().finally(() => {
      this.loop = null
      this.deps.onChange()
    })
  }

  /** Stops now (the exam in progress is given back) and clears the queue unless `keep`. */
  async stop(keep = false): Promise<void> {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    this.waitingUntil = null
    if (!keep) this.queue = []
    this.abort?.abort()
    await this.loop
    this.state = this.queue.length ? 'paused' : 'idle'
    this.current = null
    await this.persist()
    this.deps.onChange()
  }

  private async drain(): Promise<void> {
    const binary = findBinary('claude')
    if (!binary) {
      this.state = 'no_claude'
      this.note('Claude Code is not installed on this computer.')
      return
    }
    const { data } = await this.deps.client().auth.getSession()
    if (!data.session) {
      this.state = 'signed_out'
      this.note('Sign in to the shared library first.')
      return
    }
    this.abort = new AbortController()
    const signal = this.abort.signal
    const skip = new Set<string>()
    while (this.queue.length && !signal.aborted) {
      const job = this.queue[0]
      if (!job) break
      let claimed: Claimed | null
      try {
        claimed = await this.claim(job, [...skip])
      } catch (error) {
        this.note(`Could not reach the board: ${String((error as Error).message).slice(0, 120)}`)
        this.wait()
        return
      }
      if (!claimed) {
        // Nothing left for this job (finished, or someone else has the rest).
        this.queue.shift()
        await this.persist()
        this.note(`${job.label}: nothing left to do.`)
        continue
      }
      let outcome: 'done' | 'limit' | 'stopped' | 'failed'
      try {
        outcome = await this.runExam(binary, claimed, signal)
      } catch (error) {
        this.note(`${claimed.title}: ${String((error as Error).message).slice(0, 160)}`)
        outcome = 'failed'
      }
      await this.rpc('board_release', { p_doc: claimed.docId, p_kind: claimed.kind }).catch(
        () => undefined,
      )
      this.current = null
      if (outcome === 'limit') {
        this.wait()
        return
      }
      if (outcome === 'stopped') return
      if (outcome === 'failed') skip.add(claimed.docId)
      if (job.docId) {
        this.queue.shift()
        await this.persist()
      }
    }
    if (!signal.aborted) {
      this.state = 'idle'
      this.note('All done.')
    }
  }

  /** Usage limit (or the board offline): try again in 15 minutes, while Atlas is open. */
  private wait(): void {
    this.state = 'waiting'
    this.waitingUntil = Date.now() + RETRY_MS
    this.retry = setTimeout(() => this.resume(), RETRY_MS)
    this.note('Paused: trying again in 15 minutes.')
  }

  private async claim(job: BoardJob, skip: string[]): Promise<Claimed | null> {
    const rows = await this.rpc<Row[]>('board_claim', {
      p_campaign: job.campaignId,
      p_doc: job.docId,
      p_skip: skip,
    })
    const r = rows?.[0]
    if (!r) return null
    return {
      docId: String(r['doc_id']),
      pdfPath: String(r['pdf_path']),
      kind: r['kind'] === 'explain' ? 'explain' : 'transcribe',
      subject: String(r['subject']),
      title: str(r['title']) ?? 'Exam',
    }
  }

  private async questions(c: Claimed): Promise<Question[]> {
    let q = this.deps
      .client()
      .from('vcaa_questions')
      .select(
        'id, year, sitting, section, number, marks, qtype, stem, stem_md, regions, answer, mc_pct, difficulty, report_md',
      )
      .eq('doc_id', c.docId)
    q =
      c.kind === 'transcribe'
        ? q.is('stem_md', null)
        : q
            .eq('qtype', 'mc')
            .not('stem_md', 'is', null)
            .not('answer', 'is', null)
            .is('options_md', null)
    const { data, error } = await q
    if (error) throw new Error('could not load the questions')
    return ((data ?? []) as Row[])
      .map((r) => ({
        id: String(r['id']),
        year: num(r['year']),
        sitting: str(r['sitting']) ?? 'nov',
        section: str(r['section']),
        number: str(r['number']),
        marks: r['marks'] === null || r['marks'] === undefined ? null : num(r['marks']),
        qtype: str(r['qtype']) ?? '',
        stem: str(r['stem']) ?? '',
        stemMd: str(r['stem_md']),
        pages: [
          ...new Set(
            (Array.isArray(r['regions']) ? (r['regions'] as Row[]) : [])
              .map((g) => num(g['page']))
              .filter((p) => p > 0),
          ),
        ],
        answer: str(r['answer']),
        mcPct: r['mc_pct'] ?? null,
        difficulty: str(r['difficulty']),
        reportMd: str(r['report_md']),
      }))
      .sort(questionOrder)
  }

  private async topics(subject: string): Promise<string[]> {
    const cached = this.topicCache.get(subject)
    if (cached) return cached
    const { data } = await this.deps
      .client()
      .from('vcaa_topics')
      .select('areas')
      .eq('subject', subject)
      .maybeSingle()
    const titles: string[] = []
    const areas = (data as Row | null)?.['areas']
    for (const area of Array.isArray(areas) ? (areas as Row[]) : []) {
      if (!/3|4/.test(String(area['unit'] ?? ''))) continue
      for (const t of Array.isArray(area['topics']) ? (area['topics'] as Row[]) : []) {
        const title = str(t['title'])
        if (title && !titles.includes(title)) titles.push(title)
      }
    }
    this.topicCache.set(subject, titles)
    return titles
  }

  /** The exam PDF, downloaded once into Atlas's own cache. */
  private async pdf(path: string): Promise<string> {
    await mkdir(this.cacheDir, { recursive: true })
    const local = join(this.cacheDir, path.replace(/[^\w.-]+/g, '_'))
    if (existsSync(local) && (await stat(local)).size > 1000) return local
    const { data, error } = await this.deps.client().storage.from('vcaa').download(path)
    if (error) throw new Error('could not download the exam PDF')
    await writeFile(local, Buffer.from(await data.arrayBuffer()))
    return local
  }

  private async runExam(
    binary: string,
    c: Claimed,
    signal: AbortSignal,
  ): Promise<'done' | 'limit' | 'stopped' | 'failed'> {
    const qs = await this.questions(c)
    if (!qs.length) return 'done'
    const label = `${c.title}`
    this.current = { label, kind: c.kind, done: 0, total: qs.length }
    this.note(`Started ${label} (${qs.length} questions).`)
    const titles = c.kind === 'transcribe' ? await this.topics(c.subject) : []
    const pdf = c.kind === 'transcribe' ? await this.pdf(c.pdfPath) : ''
    const batches =
      c.kind === 'transcribe' ? pageBatches(qs.filter((q) => q.pages.length)) : chunk(qs, 8)
    let savedHere = 0
    let limit = false
    let next = 0
    const worker = async (): Promise<void> => {
      while (next < batches.length && !limit && !signal.aborted) {
        const batch = batches[next++]
        if (!batch) break
        try {
          const n =
            c.kind === 'transcribe'
              ? await this.transcribe(binary, c.subject, titles, pdf, batch, signal)
              : await this.explain(binary, c.subject, batch, signal)
          savedHere += n
          this.saved += n
          this.failed += batch.length - n
        } catch (error) {
          if (error instanceof AiError && error.code === 'usage_limit') {
            limit = true
            this.note('Claude usage limit reached.')
          } else if (error instanceof AiError && error.code === 'cancelled') {
            return
          } else if (error instanceof AiError && error.code === 'not_signed_in') {
            limit = true
            this.note('Claude Code is not signed in. Open Terminal and run: claude')
          } else {
            this.failed += batch.length
            this.note(`A batch failed: ${String((error as Error).message).slice(0, 120)}`)
          }
        }
        if (this.current)
          this.current = {
            ...this.current,
            done: Math.min(qs.length, this.current.done + batch.length),
          }
        this.deps.onChange()
      }
    }
    await Promise.all(Array.from({ length: PARALLEL }, worker))
    if (signal.aborted) return 'stopped'
    if (limit) return 'limit'
    this.note(`${label}: ${savedHere} of ${qs.length} saved.`)
    return savedHere ? 'done' : 'failed'
  }

  private async claude(
    binary: string,
    prompt: string,
    tools: boolean,
    signal: AbortSignal,
  ): Promise<unknown[]> {
    const args = ['-p', '--model', MODEL, '--output-format', 'json', '--no-session-persistence']
    args.push('--strict-mcp-config')
    if (tools) args.push('--tools', 'Read', '--allowedTools', 'Read', '--add-dir', this.cacheDir)
    else args.push('--tools', '')
    const result = await runCli({ binary, args, stdin: prompt, signal, timeoutMs: 15 * 60_000 })
    let reply: Row | null
    try {
      reply = JSON.parse(result.stdout) as Row
    } catch {
      reply = null
    }
    const text = str(reply?.['result']) ?? ''
    if (result.code || !reply || reply['is_error']) {
      throw classifyCliFailure(`${text}\n${result.stderr}\n${result.stdout.slice(-2000)}`)
    }
    return replyArray(text)
  }

  private async transcribe(
    binary: string,
    subject: string,
    titles: string[],
    pdf: string,
    batch: Question[],
    signal: AbortSignal,
  ): Promise<number> {
    const reply = await this.claude(
      binary,
      transcribePrompt(subject, titles, pdf, batch),
      true,
      signal,
    )
    const rows: Row[] = []
    for (const item of reply as Row[]) {
      const q = batch[Number(String(item['key'] ?? '').replace(/\D/g, '')) - 1]
      const stem = str(item['stem_md'])
      if (!q || !stem?.trim()) continue
      const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [])
      rows.push({
        id: q.id,
        stem_md: stem.slice(0, 100_000),
        sample_md: str(item['sample_md'])?.slice(0, 50_000) ?? null,
        topics: list(item['topics'])
          .filter((t) => titles.includes(t))
          .slice(0, 3),
        keywords: list(item['keywords'])
          .map((k) => k.toLowerCase().slice(0, 40))
          .slice(0, 6),
        answer: /^[A-E]$/.test(String(item['answer'] ?? '')) ? item['answer'] : null,
        difficulty: ['easy', 'medium', 'hard'].includes(String(item['difficulty']))
          ? item['difficulty']
          : null,
      })
    }
    if (!rows.length) return 0
    return num(await this.rpc('board_save_transcription', { rows, p_model: MODEL }))
  }

  private async explain(
    binary: string,
    subject: string,
    batch: Question[],
    signal: AbortSignal,
  ): Promise<number> {
    const reply = await this.claude(binary, explainPrompt(subject, batch), false, signal)
    const rows: Row[] = []
    for (const item of reply as Row[]) {
      const q = batch[Number(String(item['key'] ?? '').replace(/\D/g, '')) - 1]
      const md = str(item['options_md'])
      if (q && md && md.length >= 40) rows.push({ id: q.id, options_md: md.slice(0, 20_000) })
    }
    if (!rows.length) return 0
    return num(await this.rpc('board_save_explanations', { rows }))
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** A friendly label for a queued job. */
export function jobLabel(
  campaign: { kind: BoardKind; subject: string },
  exam?: { year: number; sitting: string; examNo: number | null },
): string {
  const subject = campaign.subject.replace(/-/g, ' ')
  const verb = campaign.kind === 'transcribe' ? 'Transcribe' : 'Explain'
  return exam ? `${verb} ${subject} ${boardExamLabel(exam)}` : `${verb} all ${subject}`
}
