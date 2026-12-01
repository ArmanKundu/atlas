/**
 * Puts a practice paper together in an official format: questions from past papers in the
 * student's question bank, then new AI-written questions, section by section, numbered from 1 in
 * each section the way VCAA papers are. The output is the Markdown layout `parseExam` reads, so
 * the paper view, PDF export and the paper workspace's question finder all work on it.
 */
import {
  isMultipleChoice,
  origin,
  questionMarks,
  solutionFor,
  type BankAnswer,
  type BankAttempt,
  type BankQuestion,
} from './bank-exam'
import { formatForUnits, formatTitle, type ExamFormat, type ExamSpec } from './vcaa-format'

/** One question ready to place: its body without the "### Question n" line. */
export interface PlacedQuestion {
  /** Text after "Question n" in the heading, e.g. "(5 marks) [medium]"; empty for MC. */
  suffix: string
  body: string
  solution: string
  marks: number
  /** Area heading (General Mathematics), when known. */
  area: string | null
  /** Question bank id, for past questions. */
  bankId: string | null
}

export interface SplitSection {
  heading: string
  questions: PlacedQuestion[]
}

const QUESTION_HEAD = /^###\s+Question\s+\d+\s*(.*)$/i
const SECTION_HEAD = /^##\s+(.*)$/
const AREA_HEAD = /^####\s+(.*)$/
const MARKS = /\((\d+)\s*marks?\)/i

/**
 * Splits an exam (or its solutions) into sections of question blocks. Text before the first
 * question of a section is dropped (the format prints its own instructions).
 */
export function splitExam(markdown: string): SplitSection[] {
  const sections: SplitSection[] = []
  let section: SplitSection | null = null
  let current: { suffix: string; lines: string[]; area: string | null } | null = null
  let area: string | null = null
  const close = (): void => {
    if (!current || !section) return
    const body = current.lines.join('\n').trim()
    const marks = Number(MARKS.exec(current.suffix)?.[1] ?? 0)
    section.questions.push({
      suffix: current.suffix,
      body,
      solution: '',
      marks: marks || 1,
      area: current.area,
      bankId: null,
    })
    current = null
  }
  for (const line of markdown.replace(/\r/g, '').split('\n')) {
    const sectionHead = SECTION_HEAD.exec(line)
    const questionHead = QUESTION_HEAD.exec(line)
    const areaHead = AREA_HEAD.exec(line)
    if (sectionHead && !line.startsWith('###')) {
      close()
      section = { heading: sectionHead[1]?.trim() ?? '', questions: [] }
      sections.push(section)
    } else if (questionHead) {
      close()
      if (!section) {
        section = { heading: '', questions: [] }
        sections.push(section)
      }
      current = { suffix: questionHead[1]?.trim() ?? '', lines: [], area }
    } else if (areaHead) {
      close()
      area = areaHead[1]?.trim() ?? null
    } else if (current) current.lines.push(line)
  }
  close()
  return sections
}

/** Pairs the AI's paper with its solutions, section by section and question by question. */
export function pairSolutions(paper: SplitSection[], solutions: SplitSection[]): SplitSection[] {
  // Solutions may come without section headings; then they run on across sections.
  const flat = solutions.flatMap((s) => s.questions)
  const bySections = solutions.length === paper.length
  let cursor = 0
  return paper.map((section, i) => ({
    ...section,
    questions: section.questions.map((q, n) => {
      const match = bySections ? solutions[i]?.questions[n] : flat[cursor]
      cursor++
      return { ...q, solution: match?.body ?? '' }
    }),
  }))
}

export interface BankPick {
  /** Per format section, the past questions placed in it. */
  sections: PlacedQuestion[][]
  questionIds: string[]
}

/** A bank question with what Atlas knows about its original page and how students did. */
export type PoolQuestion = BankQuestion & {
  difficulty?: number | null
  /** The paper the question came from, and where it sits on its pages. */
  sourceId?: string | null
  regions?: { page: number; x: number; y: number; w: number; h: number }[]
  /** Average mark from the examiner report, as a percentage of the marks. */
  stateAverage?: number | null
  mc: BankQuestion['mc'] & { pct?: Record<string, number> }
}

/** Share of students who got it right, from the examiner report (0 to 1), when known. */
export function stateSuccess(q: PoolQuestion): number | null {
  const pct = q.mc.answer ? q.mc.pct?.[q.mc.answer] : undefined
  if (pct !== undefined) return pct / 100
  // The examiner report's average, stored as a percentage of the question's marks.
  if (q.stateAverage !== null && q.stateAverage !== undefined)
    return Math.min(1, Math.max(0, q.stateAverage / 100))
  return null
}

/** Flames from how students really did: 70% or more is easy, under 45% is hard. */
export function stateDifficulty(q: PoolQuestion): 'easy' | 'medium' | 'hard' | null {
  const success = stateSuccess(q)
  if (success === null) return null
  return success >= 0.7 ? 'easy' : success >= 0.45 ? 'medium' : 'hard'
}

/** The question as it was printed: a crop of each box on the original page. */
export function cropBlock(q: PoolQuestion): string | null {
  if (!q.sourceId || !q.regions?.length) return null
  return ['```crop', JSON.stringify({ sourceId: q.sourceId, regions: q.regions }), '```'].join('\n')
}

export interface BankPickInput {
  format: ExamFormat
  spec: ExamSpec
  questions: PoolQuestion[]
  answers: BankAnswer[]
  attempts: BankAttempt[]
  /** Ids of the chosen topics; empty means any. */
  topicIds: string[]
  /** Share of each section to fill from the bank: 1 for past only, 0.5 for a mix. */
  share: number
  /** Put questions on the weakest topics and questions first. */
  weakFirst: boolean
}

function latestScores(attempts: BankAttempt[]): Map<string, number> {
  const latest = new Map<string, number>()
  const at = new Map<string, number>()
  for (const a of attempts) {
    if (a.score === null || !a.max) continue
    if ((at.get(a.questionId) ?? -Infinity) > a.createdAt) continue
    at.set(a.questionId, a.createdAt)
    latest.set(a.questionId, a.score / a.max)
  }
  return latest
}

/** Average score per topic, from the latest attempt at each question (0 to 1). */
export function topicScores(
  questions: Pick<BankQuestion, 'id' | 'topicIds'>[],
  attempts: BankAttempt[],
): Map<string, number> {
  const latest = latestScores(attempts)
  const sums = new Map<string, { total: number; n: number }>()
  for (const q of questions) {
    const score = latest.get(q.id)
    if (score === undefined) continue
    for (const t of q.topicIds) {
      const s = sums.get(t) ?? { total: 0, n: 0 }
      s.total += score
      s.n++
      sums.set(t, s)
    }
  }
  return new Map([...sums].map(([t, s]) => [t, s.total / s.n]))
}

function mcBody(q: PoolQuestion): string {
  return cropBlock(q) ?? q.stemMd.trim()
}

const tag = (q: PoolQuestion): string => {
  const d = stateDifficulty(q)
  return d ? ` [${d}]` : ''
}

function writtenParts(q: BankQuestion): string {
  const lines = [q.stemMd.trim()]
  for (const p of q.parts) {
    if (!p.text) continue
    const m = p.marks ? ` (${p.marks} mark${p.marks === 1 ? '' : 's'})` : ''
    lines.push(`**${p.part.replace(/\.$/, '')}.** ${p.text.trim()}${m}`)
  }
  const total = questionMarks(q)
  if (!q.parts.some((p) => p.text) && !/\(\d+ marks?\)\s*$/.test(lines[0] ?? ''))
    lines[0] = `${lines[0]} (${total} mark${total === 1 ? '' : 's'})`
  return lines.join('\n\n')
}

/** Chooses past questions for each section of the format, to the spec's sizes and topics. */
export function pickFromBank(input: BankPickInput): BankPick {
  const { format, spec } = input
  const latest = latestScores(input.attempts)
  const weak = topicScores(input.questions, input.attempts)
  const wanted = new Set(input.topicIds)
  const want = (d: number | null | undefined): number => {
    if (d === null || d === undefined) return 0
    if (spec.difficulty === 'easier') return d
    if (spec.difficulty === 'harder') return -d
    return Math.abs(d - 3)
  }
  const rank = (q: BankQuestion & { difficulty?: number | null }): number => {
    const tried = latest.get(q.id)
    // Untried first, then the weakest; topic weakness pulls questions forward when asked.
    let score = tried === undefined ? -1 : tried
    if (input.weakFirst) {
      const topic = Math.min(...q.topicIds.map((t) => weak.get(t) ?? 1), 1)
      score += topic - 1
    }
    return score * 10 + want(q.difficulty)
  }
  const pool = input.questions
    .filter((q) => !wanted.size || q.topicIds.some((t) => wanted.has(t)))
    .sort((a, b) => rank(a) - rank(b))
  const used = new Set<string>()
  const sections = format.sections.map((section, i) => {
    const size = spec.sections[i] ?? section
    const picked: PlacedQuestion[] = []
    if (section.kind === 'essay' || input.share <= 0) return picked
    if (section.kind === 'mc') {
      const count = Math.round(size.questions * input.share)
      for (const q of pool) {
        if (picked.length >= count) break
        if (used.has(q.id) || !isMultipleChoice(q)) continue
        used.add(q.id)
        picked.push({
          suffix: tag(q).trim(),
          body: mcBody(q),
          solution: `${origin(q)}${solutionFor(q, input.answers)}`,
          marks: 1,
          area: null,
          bankId: q.id,
        })
      }
      return picked
    }
    const target = Math.round(size.marks * input.share)
    const maxQuestions = Math.max(1, Math.round(size.questions * input.share))
    let marks = 0
    for (const q of pool) {
      if (marks >= target || picked.length >= maxQuestions) break
      if (used.has(q.id) || isMultipleChoice(q)) continue
      const m = questionMarks(q)
      if (marks + m > target + 2) continue
      used.add(q.id)
      picked.push({
        suffix: `(${m} mark${m === 1 ? '' : 's'})${tag(q)}`,
        body: cropBlock(q) ?? writtenParts(q),
        solution: `${origin(q)}${solutionFor(q, input.answers)}`,
        marks: m,
        area: null,
        bankId: q.id,
      })
      marks += m
    }
    return picked
  })
  return { sections, questionIds: [...used] }
}

/** What is left for the AI to write after the bank's questions are placed. */
export function remainingSpec(format: ExamFormat, spec: ExamSpec, pick: BankPick): ExamSpec {
  return {
    ...spec,
    sections: format.sections.map((section, i) => {
      const size = spec.sections[i] ?? section
      const placed = pick.sections[i] ?? []
      const marks = placed.reduce((n, q) => n + q.marks, 0)
      return {
        letter: section.letter,
        questions: Math.max(0, size.questions - placed.length),
        marks: Math.max(0, size.marks - marks),
      }
    }),
  }
}

export const needsAi = (spec: ExamSpec): boolean =>
  spec.sections.some((s) => s.questions > 0 && s.marks > 0)

function sectionHeading(format: ExamFormat, i: number): string {
  const s = format.sections[i]
  if (!s) return 'Questions'
  if (!s.letter) return 'Questions'
  return `Section ${s.letter}${s.name ? ` - ${s.name}` : ''}`
}

/**
 * Places bank questions first, then the AI's, into the format's sections and writes the paper
 * and solutions Markdown. AI sections are matched by letter when they carry one, else in order.
 */
export function composeExam(
  format: ExamFormat,
  title: string,
  bank: BankPick,
  ai: SplitSection[],
): { bodyMd: string; solutionsMd: string; marks: number } {
  const letterOf = (heading: string): string =>
    /^section\s+([a-d])\b/i.exec(heading)?.[1]?.toUpperCase() ?? ''
  const aiFor = (i: number): PlacedQuestion[] => {
    const letter = format.sections[i]?.letter ?? ''
    const byLetter = letter ? ai.find((s) => letterOf(s.heading) === letter) : undefined
    if (byLetter) return byLetter.questions
    if (ai.every((s) => !letterOf(s.heading))) return ai[i]?.questions ?? []
    return format.sections.length === 1 ? ai.flatMap((s) => s.questions) : []
  }
  const body = [`# ${title}`]
  const sol = [`# ${title}`]
  let marks = 0
  format.sections.forEach((section, i) => {
    let questions = [...(bank.sections[i] ?? []), ...aiFor(i)]
    if (format.areas.length) {
      const order = (q: PlacedQuestion): number => {
        const at = format.areas.findIndex((a) => q.area && a.toLowerCase() === q.area.toLowerCase())
        return at === -1 ? format.areas.length : at
      }
      questions = questions
        .map((q, n) => ({ q, n }))
        .sort((a, b) => order(a.q) - order(b.q) || a.n - b.n)
        .map(({ q }) => q)
    }
    if (!questions.length) return
    const heading = `## ${sectionHeading(format, i)}`
    body.push(heading)
    sol.push(heading)
    let area: string | null = null
    questions.forEach((q, n) => {
      if (q.area && q.area !== area) {
        area = q.area
        body.push(`#### ${q.area}`)
      }
      const level = /\[(easy|medium|hard)\]/i.exec(q.suffix)?.[0]
      const suffix =
        section.kind === 'mc'
          ? level
            ? ` ${level}`
            : ''
          : q.suffix
            ? ` ${q.suffix}`
            : ` (${q.marks} marks)`
      body.push(`### Question ${n + 1}${suffix}\n\n${q.body}`)
      sol.push(
        `### Question ${n + 1}\n\n${q.solution.trim() || '_No solution was written for this question._'}`,
      )
      marks += section.kind === 'mc' ? 1 : q.marks
    })
  })
  return { bodyMd: body.join('\n\n'), solutionsMd: sol.join('\n\n'), marks }
}

/** A plain title for a generated paper. */
export function examTitle(format: ExamFormat, spec: ExamSpec): string {
  const topics = spec.topics.slice(0, 2).join(', ')
  const more = spec.topics.length > 2 ? ` +${spec.topics.length - 2}` : ''
  const named = formatForUnits(format, spec.units) ?? format
  return `${formatTitle(named)} practice exam${topics ? `: ${topics}${more}` : ''}`
}
