/**
 * Splits the AI's share of a practice paper into small pieces written at the same time. One long
 * call that writes a whole paper and its marking guide can take ten minutes and hit the time
 * limit; four short ones finish in a fraction of that. A quick outline first gives every question
 * its own sub-topic and context, so pieces written in parallel never repeat each other.
 */
import { pairSolutions, splitExam, type PlacedQuestion, type SplitSection } from './exam-compose'
import { sectionLabel, specPrompt, type ExamFormat, type ExamSpec } from './vcaa-format'

export const SOLUTIONS_SEPARATOR = '===SOLUTIONS==='

/** Most multiple-choice questions one piece writes. */
const MC_PER_BATCH = 10
/** Roughly the most written marks one piece writes. */
const MARKS_PER_BATCH = 20

export interface ExamBatch {
  /** Index of the format section this piece writes into. */
  section: number
  /** Question numbers inside that section, from 1, for the outline and progress. */
  from: number
  to: number
  questions: number
  marks: number
  /** Shown while it is written, e.g. "Section B, questions 1–2". */
  label: string
}

/** One plan line per question, from the outline call: what it tests and its context. */
export type ExamOutline = Record<string, string[]>

const splitEvenly = (total: number, parts: number): number[] =>
  Array.from(
    { length: parts },
    (_, i) => Math.floor(total / parts) + (i < total % parts ? 1 : 0),
  ).filter((n) => n > 0)

const sectionKey = (format: ExamFormat, i: number): string =>
  format.sections[i]?.letter || String(i + 1)

/** The pieces to write for what is left of the paper. */
export function planBatches(format: ExamFormat, rest: ExamSpec): ExamBatch[] {
  const batches: ExamBatch[] = []
  format.sections.forEach((section, i) => {
    const size = rest.sections[i]
    if (!size || size.questions <= 0 || size.marks <= 0) return
    const name = sectionLabel(section) || 'Questions'
    if (section.kind === 'mc') {
      let from = 1
      for (const n of splitEvenly(size.questions, Math.ceil(size.questions / MC_PER_BATCH))) {
        batches.push({
          section: i,
          from,
          to: from + n - 1,
          questions: n,
          marks: n,
          label: `${name}, questions ${from}–${from + n - 1}`,
        })
        from += n
      }
      return
    }
    const parts =
      section.kind === 'essay'
        ? 1
        : Math.max(1, Math.min(size.questions, Math.ceil(size.marks / MARKS_PER_BATCH)))
    const counts = splitEvenly(size.questions, parts)
    let from = 1
    let marksLeft = size.marks
    counts.forEach((n, k) => {
      const last = k === counts.length - 1
      const share = last ? marksLeft : Math.max(n, Math.round((size.marks * n) / size.questions))
      marksLeft -= share
      batches.push({
        section: i,
        from,
        to: from + n - 1,
        questions: n,
        marks: share,
        label: n === 1 ? `${name}, question ${from}` : `${name}, questions ${from}–${from + n - 1}`,
      })
      from += n
    })
  })
  return batches
}

/** The spec for one piece: its own section and size, every other section empty. */
function batchSpec(format: ExamFormat, rest: ExamSpec, batch: ExamBatch): ExamSpec {
  return {
    ...rest,
    sections: format.sections.map((s, i) => ({
      letter: s.letter,
      questions: i === batch.section ? batch.questions : 0,
      marks: i === batch.section ? batch.marks : 0,
    })),
  }
}

/** Asks for a one-line plan per question, so parallel pieces cover different ground. */
export function outlinePrompt(format: ExamFormat, rest: ExamSpec): string {
  const keys = format.sections
    .map((s, i) => ({ key: sectionKey(format, i), n: rest.sections[i]?.questions ?? 0, s }))
    .filter((x) => x.n > 0)
  return [
    specPrompt(format, rest, 0),
    '',
    'Do not write the questions yet. Plan them: for each question, one short line naming the sub-topic or dot point it tests and its specific context (the reaction, compound, function, scenario or data it uses), so that no two questions test the same thing or share a context, and together they cover the course the way a real paper does.',
    'Output ONLY JSON, with no commentary and no code fence, in this shape:',
    `{${keys.map((x) => `"${x.key}": [${x.n} strings]`).join(', ')}}`,
  ].join('\n')
}

/** Reads the outline; anything unreadable gives an empty outline (the pieces still get written). */
export function parseOutline(text: string): ExamOutline {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) return {}
  try {
    const data = JSON.parse(text.slice(start, end + 1)) as unknown
    if (!data || typeof data !== 'object') return {}
    const out: ExamOutline = {}
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (Array.isArray(value))
        out[key] = value.map((v) => (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 300))
    }
    return out
  } catch {
    return {}
  }
}

/** The prompt for one piece, with its share of the outline and what the others cover. */
export function batchPrompt(
  format: ExamFormat,
  rest: ExamSpec,
  batch: ExamBatch,
  all: ExamBatch[],
  outline: ExamOutline,
  extra: string[] = [],
): string {
  const key = sectionKey(format, batch.section)
  const plan = outline[key] ?? []
  const mine = plan.slice(batch.from - 1, batch.to)
  const others = all
    .filter((b) => b !== batch)
    .flatMap((b) => (outline[sectionKey(format, b.section)] ?? []).slice(b.from - 1, b.to))
  const index = all.indexOf(batch)
  return [
    specPrompt(format, batchSpec(format, rest, batch), 0),
    ...extra,
    all.length > 1
      ? `This is one piece of a longer paper (${batch.label}); other writers are doing the rest at the same time. Number your questions from 1.`
      : '',
    mine.length === batch.questions
      ? `Write these questions, in this order:\n${mine.map((line, n) => `${n + 1}. ${line}`).join('\n')}`
      : all.length > 1
        ? `To avoid overlapping the other pieces, draw mainly on part ${index + 1} of ${all.length} of the course, taking its areas of study in order.`
        : '',
    others.length
      ? `The other pieces cover these, so do not test the same thing or reuse their reactions, compounds, functions or scenarios:\n${others.map((line) => `- ${line}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/** Reads one piece's reply into its questions, with their solutions attached. */
export function readBatch(text: string): PlacedQuestion[] {
  const [paper = '', solutions = ''] = text.split(SOLUTIONS_SEPARATOR)
  return pairSolutions(splitExam(paper), splitExam(solutions)).flatMap((s) => s.questions)
}

/** Puts the pieces back into sections, in order, ready for `composeExam`. */
export function mergeBatches(
  format: ExamFormat,
  done: { batch: ExamBatch; questions: PlacedQuestion[] }[],
): SplitSection[] {
  const sorted = [...done].sort(
    (a, b) => a.batch.section - b.batch.section || a.batch.from - b.batch.from,
  )
  return format.sections.map((s, i) => ({
    heading: s.letter ? `Section ${s.letter}` : 'Questions',
    questions: sorted.filter((d) => d.batch.section === i).flatMap((d) => d.questions),
  }))
}
