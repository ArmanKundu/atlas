/**
 * Builds a practice paper from the student's own question bank, with no AI: multiple-choice
 * questions first, then written questions up to the mark target. Questions not yet tried come
 * first, then the ones done worst. The output uses the same Markdown layout as AI-built papers,
 * so the paper view and PDF export work unchanged.
 */

export interface BankQuestion {
  id: string
  year: number | null
  paper: string | null
  number: string | null
  marks: number | null
  stemMd: string
  parts: { part: string; marks?: number | null; text?: string }[]
  topicIds: string[]
  qtype: string | null
  mc: { answer?: string; options?: string[]; comment?: string }
  sampleMd: string | null
  /** Section letter on the original paper ("A", "B"), when known. */
  section?: string | null
  /** The paper it came from, as the library names it ("2026 VCAA Exam (NHT)"). */
  label?: string | null
  /** Shared, checked explanation of every option, from the question bank (D-084). */
  optionsMd?: string | null
}

export interface BankAnswer {
  questionId: string
  kind: string
  contentMd: string
}

export interface BankAttempt {
  questionId: string
  score: number | null
  max: number | null
  createdAt: number
}

export interface BankExamInput {
  title: string
  questions: BankQuestion[]
  answers: BankAnswer[]
  attempts: BankAttempt[]
  /** Only use questions tagged with one of these topics; empty means any. */
  topicIds: string[]
  multipleChoice: number
  extendedMarks: number
}

export interface BankExam {
  title: string
  bodyMd: string
  solutionsMd: string
  questionIds: string[]
  multipleChoice: number
  extendedMarks: number
}

export const isMultipleChoice = (q: BankQuestion): boolean =>
  q.qtype === 'mc' || q.qtype === 'multiple_choice' || (q.mc.options?.length ?? 0) > 0

export function questionMarks(q: BankQuestion): number {
  if (q.marks !== null && q.marks > 0) return q.marks
  const fromParts = q.parts.reduce((n, p) => n + (p.marks ?? 0), 0)
  return fromParts || 1
}

/** Lower is more worth practising: untried first, then the weakest latest score. */
function need(id: string, latest: Map<string, number>): number {
  const pct = latest.get(id)
  return pct === undefined ? -1 : pct
}

const ANSWER_ORDER = ['official_solution', 'examiner_report', 'sample', 'ai']
const MC_ORDER = ['official_solution', 'sample', 'examiner_report', 'ai']
/** A report comment longer than this on a multiple-choice question was split from the wrong place. */
const MC_REPORT_LIMIT = 900

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth']

/**
 * Examiner report text, laid out to scan: each "The first mark was awarded for …" becomes its own
 * bullet with a mark code, and the common-error remarks go under their own heading. Text that has
 * none of these is returned with one sentence group per paragraph.
 */
export function tidyReport(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  const markAt =
    /(?:The|This)\s+(first|second|third|fourth|fifth|sixth|seventh|eighth|one|next|final)\s+mark\s+(?:was|is)\s+(?:awarded|given)\s+for\s+/gi
  const errorAt =
    /(?:One of the most common|The most common|A common|Common)\s+(?:errors?|mistakes?|issues?)\b[^.]*?(?:was|were|included|occurred)?\s*/i
  const pieces: { kind: 'mark' | 'text'; n?: number; body: string }[] = []
  let last = 0
  let count = 0
  for (const m of clean.matchAll(markAt)) {
    const before = clean.slice(last, m.index).trim()
    const prev = pieces.at(-1)
    if (before) {
      if (prev?.kind === 'mark') prev.body = `${prev.body} ${before}`.trim()
      else pieces.push({ kind: 'text', body: before })
    }
    const word = (m[1] ?? '').toLowerCase()
    const at = ORDINALS.indexOf(word)
    count = at >= 0 ? at + 1 : count + 1
    pieces.push({ kind: 'mark', n: count, body: '' })
    last = (m.index ?? 0) + m[0].length
  }
  const tail = clean.slice(last).trim()
  const end = pieces.at(-1)
  if (tail) {
    if (end?.kind === 'mark') end.body = tail
    else pieces.push({ kind: 'text', body: tail })
  }
  const out: string[] = []
  const errors: string[] = []
  const lead: string[] = []
  for (const piece of pieces) {
    let body = piece.body.trim()
    const err = errorAt.exec(body)
    if (err && err.index !== undefined) {
      errors.push(body.slice(err.index).trim())
      body = body.slice(0, err.index).trim()
    }
    if (!body) continue
    if (piece.kind === 'mark') {
      const first = body.charAt(0).toUpperCase() + body.slice(1)
      out.push(`- **Mark ${piece.n}:** ${first}`)
    } else lead.push(body)
  }
  const blocks: string[] = []
  if (lead.length) blocks.push(lead.join(' '))
  if (out.length) blocks.push(out.join('\n'))
  if (errors.length) blocks.push(`**Common errors:** ${errors.join(' ')}`)
  return blocks.join('\n\n')
}

export function solutionFor(q: BankQuestion, answers: BankAnswer[]): string {
  const mc = isMultipleChoice(q)
  const order = mc ? MC_ORDER : ANSWER_ORDER
  const own = answers
    .filter((a) => a.questionId === q.id && a.contentMd.trim())
    .filter((a) => !(mc && a.kind === 'examiner_report' && a.contentMd.length > MC_REPORT_LIMIT))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))[0]
  const parts: string[] = []
  if (mc && q.mc.answer) parts.push(`**${q.mc.answer}**`)
  if (mc && q.optionsMd?.trim()) parts.push(q.optionsMd.trim())
  else if (own)
    parts.push(own.kind === 'examiner_report' ? tidyReport(own.contentMd) : own.contentMd.trim())
  else if (q.sampleMd) parts.push(q.sampleMd.trim())
  else if (mc && q.mc.comment) parts.push(tidyReport(q.mc.comment))
  if (!parts.length) parts.push('_No solution saved for this question yet._')
  return parts.join('\n\n')
}

export function origin(q: BankQuestion): string {
  const where =
    q.label?.trim() || [q.year ? String(q.year) : '', q.paper ?? ''].filter(Boolean).join(' ')
  const number = q.number ? `${q.section ? `Section ${q.section}, ` : ''}Question ${q.number}` : ''
  const text = [where, number].filter(Boolean).join(', ')
  return text ? `_From ${text}._\n\n` : ''
}

function writtenBody(q: BankQuestion, n: number): string {
  const total = questionMarks(q)
  const lines = [`### Question ${n} (${total} mark${total === 1 ? '' : 's'})`, q.stemMd.trim()]
  for (const p of q.parts) {
    if (!p.text) continue
    const m = p.marks ? ` (${p.marks} mark${p.marks === 1 ? '' : 's'})` : ''
    lines.push(`**${p.part.replace(/\.$/, '')}.** ${p.text.trim()}${m}`)
  }
  if (!q.parts.some((p) => p.text) && !/\(\d+ marks?\)\s*$/.test(q.stemMd.trim()))
    lines[1] = `${lines[1]} (${total} mark${total === 1 ? '' : 's'})`
  return lines.join('\n\n')
}

export function buildBankExam(input: BankExamInput): BankExam {
  const latest = new Map<string, number>()
  const latestAt = new Map<string, number>()
  for (const a of input.attempts) {
    if (a.score === null || !a.max) continue
    if ((latestAt.get(a.questionId) ?? -Infinity) > a.createdAt) continue
    latestAt.set(a.questionId, a.createdAt)
    latest.set(a.questionId, (a.score / a.max) * 100)
  }
  const wanted = new Set(input.topicIds)
  const pool = input.questions
    .filter((q) => !wanted.size || q.topicIds.some((t) => wanted.has(t)))
    .sort((a, b) => need(a.id, latest) - need(b.id, latest))

  const mc = pool.filter(isMultipleChoice).slice(0, Math.max(0, input.multipleChoice))
  const written: BankQuestion[] = []
  let marks = 0
  for (const q of pool) {
    if (isMultipleChoice(q)) continue
    if (marks >= input.extendedMarks) break
    const m = questionMarks(q)
    if (marks + m > input.extendedMarks + 2) continue
    written.push(q)
    marks += m
  }

  const body: string[] = [`# ${input.title}`]
  const sol: string[] = []
  if (mc.length) {
    body.push('## Section A - Multiple-choice questions')
    sol.push('## Section A - Multiple-choice questions')
    mc.forEach((q, i) => {
      body.push(`### Question ${i + 1}\n\n${q.stemMd.trim()}`)
      sol.push(`### Question ${i + 1}\n\n${origin(q)}${solutionFor(q, input.answers)}`)
    })
  }
  if (written.length) {
    body.push('## Section B - Short-answer and extended-response questions')
    sol.push('## Section B - Short-answer and extended-response questions')
    written.forEach((q, i) => {
      body.push(writtenBody(q, i + 1))
      sol.push(`### Question ${i + 1}\n\n${origin(q)}${solutionFor(q, input.answers)}`)
    })
  }
  return {
    title: input.title,
    bodyMd: body.join('\n\n'),
    solutionsMd: sol.join('\n\n'),
    questionIds: [...mc, ...written].map((q) => q.id),
    multipleChoice: mc.length,
    extendedMarks: marks,
  }
}
