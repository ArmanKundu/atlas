/**
 * Marking a whole paper the student has answered (typed in after sitting it on paper, or read from
 * a scan), and the feedback sheet that follows: per question what earned and lost marks, an
 * improved response and what to memorise, then a summary and a memorise sheet. Pure functions:
 * the renderer gathers the questions and answers, the AI marks batches, and this module writes the
 * prompts, reads the replies and lays out the sheet in Atlas's Markdown house style.
 */

export interface MarkItem {
  /** Stable key in prompts and replies, like "A3" or "B2". */
  key: string
  questionId: string
  title: string
  marks: number
  /** The question as text (stem and parts), as well as Atlas has it. */
  questionMd: string
  /** Marking guide, examiner report or sample answer, when the library has one. */
  guideMd: string
  /** Multiple choice: the correct letter, when known. */
  mcAnswer: string | null
  /** The student's answer: a letter for multiple choice, text otherwise. */
  given: string
}

export interface MarkResult {
  key: string
  score: number
  max: number
  /** What earned marks, quoting the student. */
  good: string[]
  /** What lost marks, each with the mark it cost. */
  lost: string[]
  /** A full-mark answer in the student's voice and at their length. */
  improved: string
  /** Facts, definitions, formulas or phrasings worth learning by heart. */
  memorise: string[]
  type: MistakeType
}

export const MISTAKE_TYPES = [
  'none',
  'concept',
  'careless',
  'command_term',
  'working',
  'knowledge_gap',
  'unanswered',
] as const
export type MistakeType = (typeof MISTAKE_TYPES)[number]

export const MISTAKE_LABELS: Record<MistakeType, string> = {
  none: 'Full marks',
  concept: 'Misunderstood idea',
  careless: 'Careless slip',
  command_term: 'Did not answer the command term',
  working: 'Working or units',
  knowledge_gap: 'Did not know it',
  unanswered: 'Not answered',
}

const isLetter = (s: string): boolean => /^[A-E]$/i.test(s.trim())

/** Multiple-choice answers with a known key are marked here, without the AI. */
export function markMultipleChoice(item: MarkItem): MarkResult | null {
  if (!item.mcAnswer || !isLetter(item.given)) return null
  const right = item.given.trim().toUpperCase() === item.mcAnswer.trim().toUpperCase()
  return right
    ? {
        key: item.key,
        score: item.marks,
        max: item.marks,
        good: [`Chose ${item.mcAnswer.toUpperCase()}, the correct answer.`],
        lost: [],
        improved: '',
        memorise: [],
        type: 'none',
      }
    : null
}

/** A question left blank gets no marks; the AI still writes the model answer for it. */
export const isBlank = (item: MarkItem): boolean => !item.given.trim()

/**
 * Splits the questions the AI must mark into batches of at most `maxMarks` marks or `maxItems`
 * questions, so each reply stays short enough to come back quickly and in one piece.
 */
export function batchItems(items: MarkItem[], maxMarks = 20, maxItems = 6): MarkItem[][] {
  const out: MarkItem[][] = []
  let current: MarkItem[] = []
  let marks = 0
  for (const item of items) {
    if (current.length && (marks + item.marks > maxMarks || current.length >= maxItems)) {
      out.push(current)
      current = []
      marks = 0
    }
    current.push(item)
    marks += item.marks
  }
  if (current.length) out.push(current)
  return out
}

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n)} …` : s)

export function markPrompt(subject: string, paper: string, items: MarkItem[]): string {
  const blocks = items.map((item) =>
    [
      `=== ${item.key}: ${item.title} (${item.marks} mark${item.marks === 1 ? '' : 's'}) ===`,
      `Question:\n${clip(item.questionMd.trim() || '(only the number is known: use the marking guide)', 6000)}`,
      item.mcAnswer ? `Correct option: ${item.mcAnswer}` : '',
      item.guideMd.trim()
        ? `Marking guide / examiner report:\n${clip(item.guideMd.trim(), 6000)}`
        : 'Marking guide: none on file. Mark as a VCAA assessor would, from the course.',
      `Student's answer:\n${item.given.trim() ? clip(item.given.trim(), 8000) : '(left blank)'}`,
    ]
      .filter(Boolean)
      .join('\n'),
  )
  return [`Subject: ${subject}`, `Paper: ${paper}`, '', ...blocks].join('\n\n')
}

/** Transcribing a scan of handwritten answers into one answer per question key. */
export function transcribePrompt(paper: string, items: MarkItem[]): string {
  return [
    `Paper: ${paper}`,
    'The attached file(s) are the student’s handwritten answers to this paper. Find the answer to each question below and copy it out word for word (maths in LaTeX between $ signs, chemical formulas as \\ce{...}). For multiple choice give just the letter they chose. Leave a question out if you cannot find its answer.',
    '',
    ...items.map(
      (i) => `${i.key}: ${i.title} (${i.marks} marks)${i.mcAnswer ? ' [multiple choice]' : ''}`,
    ),
  ].join('\n')
}

function jsonArray(text: string): unknown[] {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start === -1 || end <= start) return []
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const strings = (v: unknown, n = 8): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .slice(0, n)
        .map((x) => clip(x.trim(), 1200))
    : []

/** Reads the AI's marking reply; entries for unknown keys or with no score are dropped. */
export function readMarks(text: string, items: MarkItem[]): MarkResult[] {
  const byKey = new Map(items.map((i) => [i.key.toUpperCase(), i]))
  const out: MarkResult[] = []
  for (const raw of jsonArray(text)) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const item = byKey.get(String(r['key'] ?? '').toUpperCase())
    if (!item) continue
    const score = Number(r['score'])
    if (!Number.isFinite(score)) continue
    const type = MISTAKE_TYPES.includes(r['type'] as MistakeType)
      ? (r['type'] as MistakeType)
      : 'concept'
    const final = Math.max(0, Math.min(item.marks, Math.round(score * 2) / 2))
    out.push({
      key: item.key,
      score: final,
      max: item.marks,
      good: strings(r['good']),
      lost: strings(r['lost']),
      improved: typeof r['improved'] === 'string' ? clip(r['improved'].trim(), 6000) : '',
      memorise: strings(r['memorise'], 6),
      type: isBlank(item) ? 'unanswered' : final >= item.marks ? 'none' : type,
    })
  }
  return out
}

/** Reads a scan transcription: key → answer text. */
export function readTranscription(text: string, items: MarkItem[]): Record<string, string> {
  const keys = new Set(items.map((i) => i.key.toUpperCase()))
  const out: Record<string, string> = {}
  for (const raw of jsonArray(text)) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const key = String(r['key'] ?? '').toUpperCase()
    const answer = typeof r['answer'] === 'string' ? r['answer'].trim() : ''
    if (keys.has(key) && answer) out[key] = clip(answer, 8000)
  }
  return out
}

export interface FeedbackSheet {
  title: string
  subject: string
  at: number
  score: number
  max: number
  items: MarkItem[]
  results: MarkResult[]
  /** The AI's overall summary, in Markdown; empty when it could not be written. */
  summaryMd: string
}

const pct = (score: number, max: number): number => (max ? Math.round((score / max) * 100) : 0)

const quote = (text: string): string =>
  text
    .trim()
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')

/** Short facts for the summary prompt: one line per question. */
export function summaryPrompt(sheet: Omit<FeedbackSheet, 'summaryMd'>): string {
  const byKey = new Map(sheet.results.map((r) => [r.key, r]))
  return [
    `Subject: ${sheet.subject}`,
    `Paper: ${sheet.title}`,
    `Score: ${sheet.score}/${sheet.max} (${pct(sheet.score, sheet.max)}%)`,
    '',
    ...sheet.items.map((i) => {
      const r = byKey.get(i.key)
      if (!r) return `${i.key} ${i.title}: not marked`
      return `${i.key} ${i.title}: ${r.score}/${r.max} (${MISTAKE_LABELS[r.type]}). Lost: ${r.lost.join(' | ') || 'nothing'}. Memorise: ${r.memorise.join(' | ') || '-'}`
    }),
  ].join('\n')
}

/** The whole feedback sheet as Markdown, ready for the screen and the PDF. */
export function feedbackMarkdown(sheet: FeedbackSheet): string {
  const byKey = new Map(sheet.results.map((r) => [r.key, r]))
  const date = new Date(sheet.at).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const out: string[] = [
    `# Feedback: ${sheet.title}`,
    `${sheet.subject} · ${date} · **${sheet.score} / ${sheet.max} (${pct(sheet.score, sheet.max)}%)**`,
    '## Your marks',
    '| Question | Mark | What happened |',
    '|---|---|---|',
    ...sheet.items.map((i) => {
      const r = byKey.get(i.key)
      return `| ${i.title} | ${r ? `${r.score} / ${r.max}` : '–'} | ${r ? MISTAKE_LABELS[r.type] : 'Not marked'} |`
    }),
  ]
  const types = new Map<MistakeType, number>()
  for (const r of sheet.results) {
    if (r.type === 'none') continue
    types.set(r.type, (types.get(r.type) ?? 0) + (r.max - r.score))
  }
  if (types.size) {
    out.push(
      '**Where the marks went:** ' +
        [...types.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([t, n]) => `${MISTAKE_LABELS[t]} (${n} mark${n === 1 ? '' : 's'})`)
          .join(' · '),
    )
  }
  if (sheet.summaryMd.trim()) out.push('## Summary', sheet.summaryMd.trim())

  out.push('## Question by question')
  for (const item of sheet.items) {
    const r = byKey.get(item.key)
    if (!r) continue
    if (r.type === 'none' && !r.memorise.length) {
      out.push(`### ${item.title} · ${r.score} / ${r.max} ✓`)
      continue
    }
    out.push(`### ${item.title} · ${r.score} / ${r.max}`)
    out.push(
      item.given.trim()
        ? `**Your answer**\n\n${quote(item.given)}`
        : '**Your answer:** left blank.',
    )
    if (r.good.length)
      out.push(`**What earned marks**\n\n${r.good.map((g) => `- ${g}`).join('\n')}`)
    if (r.lost.length)
      out.push(`**Where marks were lost**\n\n${r.lost.map((l) => `- ${l}`).join('\n')}`)
    if (r.improved.trim())
      out.push(`> [!solution] Improved response\n${quote(r.improved).replace(/^> /, '> ')}`)
    if (r.memorise.length)
      out.push(`> [!reminder] Memorise\n${r.memorise.map((m) => `> - ${m}`).join('\n')}`)
  }

  const memorise = [...new Set(sheet.results.flatMap((r) => r.memorise))]
  if (memorise.length) {
    out.push(
      '## Memorise sheet',
      'Everything worth learning by heart from this paper, in one place. Cover it, recall it, check it.',
      `> [!recall] Learn these\n${memorise.map((m) => `> - ${m}`).join('\n')}`,
    )
  }
  return out.join('\n\n')
}

/** Total score of the marked results. */
export function totalScore(results: MarkResult[]): number {
  return results.reduce((n, r) => n + r.score, 0)
}
