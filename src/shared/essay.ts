/**
 * The English essay workspace: a prompt, a plan (contention and body paragraphs) and a draft, with
 * quick checks a student can act on before asking the tutor for feedback.
 */

export const ESSAY_KINDS = [
  'text-response',
  'argument-analysis',
  'comparative',
  'creative',
] as const
export type EssayKind = (typeof ESSAY_KINDS)[number]

export const ESSAY_KIND_LABELS: Record<EssayKind, string> = {
  'text-response': 'Text response',
  'argument-analysis': 'Analysing argument',
  comparative: 'Comparative',
  creative: 'Creative response',
}

/** What each kind of piece is judged on, used in the plan hints and the feedback prompt. */
export const ESSAY_KIND_HINTS: Record<EssayKind, string> = {
  'text-response':
    'A clear contention that answers the whole prompt, topic sentences that argue, close analysis of quotes and the author’s views and values.',
  'argument-analysis':
    'The writer’s contention and tone, how arguments and language work to persuade the audience, and the effect on readers. Not your own opinion.',
  comparative:
    'Ideas that compare both texts in every paragraph, links and differences, and evidence from each text.',
  creative:
    'A piece that grows out of the text’s ideas, a consistent voice and form, and a written explanation of your choices.',
}

export interface BodyParagraph {
  id: string
  /** The argument this paragraph makes (topic sentence idea). */
  point: string
  /** Quotes or examples. */
  evidence: string
}

export interface Essay {
  id: string
  title: string
  kind: EssayKind
  prompt: string
  contention: string
  paragraphs: BodyParagraph[]
  draft: string
  /** The tutor's last feedback, kept with the draft it was about. */
  feedback?: string
  updatedAt: number
}

export function newEssay(id: string, now: number): Essay {
  return {
    id,
    title: '',
    kind: 'text-response',
    prompt: '',
    contention: '',
    paragraphs: [
      { id: `${id}-1`, point: '', evidence: '' },
      { id: `${id}-2`, point: '', evidence: '' },
      { id: `${id}-3`, point: '', evidence: '' },
    ],
    draft: '',
    updatedAt: now,
  }
}

export function wordCount(text: string): number {
  const t = text.trim()
  return t ? t.split(/\s+/).length : 0
}

/** Paragraphs are blocks separated by a blank line (or a single newline, as students type). */
export function paragraphsOf(text: string): string[] {
  return text
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean)
}

function sentencesOf(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=["“'‘A-Z])/)
    .map((s) => s.trim())
    .filter((s) => wordCount(s) > 0)
}

/** Quoted evidence: text in straight or curly double quotes, or single curly quotes. */
export function quotesIn(text: string): string[] {
  return [...text.matchAll(/["“]([^"”]{2,}?)["”]|‘([^’]{2,}?)’/g)].map((m) => m[1] ?? m[2] ?? '')
}

const STOP = new Set(
  'the a an and or but of to in on at for with as by is are was were be been this that these those it its from which who whom their his her they them he she we our not also into than then so such can'.split(
    ' ',
  ),
)

/** Words of six or more letters used four or more times, most repeated first. */
export function overused(text: string): { word: string; count: number }[] {
  const counts = new Map<string, number>()
  // Lower-case words only, so names (Miller, Abigail) are not counted as overused.
  for (const raw of text.match(/(?<![A-Za-z’'])[a-z][a-z’']*/g) ?? []) {
    const word = raw.replace(/[’']s$/, '')
    if (word.length < 6 || STOP.has(word)) continue
    counts.set(word, (counts.get(word) ?? 0) + 1)
  }
  return [...counts]
    .filter(([, n]) => n >= 4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word, count]) => ({ word, count }))
}

export interface EssayCheck {
  id: string
  ok: boolean
  label: string
  detail: string
}

/** Quick structural checks on a draft. Gentle signals, not marks. */
export function checkDraft(essay: Pick<Essay, 'kind' | 'draft' | 'contention'>): EssayCheck[] {
  const paras = paragraphsOf(essay.draft)
  const words = wordCount(essay.draft)
  const sentences = sentencesOf(essay.draft)
  const avg = sentences.length ? words / sentences.length : 0
  const quotes = quotesIn(essay.draft)
  const firstPerson =
    (essay.draft.match(/\bI\b/g) ?? []).length +
    (essay.draft.match(/\b(me|my|mine)\b/gi) ?? []).length
  const repeats = overused(essay.draft)
  const checks: EssayCheck[] = [
    {
      id: 'length',
      ok: words >= 800,
      label: 'Length',
      detail:
        words >= 800
          ? `${words} words: about what a strong exam piece runs to.`
          : `${words} words. Strong exam pieces are usually 800 to 1,200 words.`,
    },
    {
      id: 'structure',
      ok: paras.length >= 5,
      label: 'Structure',
      detail:
        paras.length >= 5
          ? `${paras.length} paragraphs: introduction, body and conclusion are there.`
          : `${paras.length} paragraph${paras.length === 1 ? '' : 's'}. Aim for an introduction, three or four body paragraphs and a conclusion.`,
    },
    {
      id: 'evidence',
      ok: quotes.length >= 6,
      label: 'Evidence',
      detail:
        quotes.length >= 6
          ? `${quotes.length} quotes. Make sure each one is analysed, not just dropped in.`
          : `${quotes.length} quote${quotes.length === 1 ? '' : 's'}. Use two or three short quotes in each body paragraph.`,
    },
    {
      id: 'sentences',
      ok: sentences.length === 0 || (avg >= 12 && avg <= 32),
      label: 'Sentences',
      detail:
        sentences.length === 0
          ? 'Nothing to measure yet.'
          : avg > 32
            ? `Sentences average ${Math.round(avg)} words. Split the longest so each makes one point.`
            : avg < 12
              ? `Sentences average ${Math.round(avg)} words. Join some to show how ideas connect.`
              : `Sentences average ${Math.round(avg)} words: easy to follow.`,
    },
  ]
  if (essay.kind !== 'creative')
    checks.push({
      id: 'voice',
      ok: firstPerson === 0,
      label: 'Formal voice',
      detail:
        firstPerson === 0
          ? 'No “I” or “my”: the voice stays formal.'
          : `“I” or “my” appears ${firstPerson} time${firstPerson === 1 ? '' : 's'}. Argue in the third person.`,
    })
  checks.push({
    id: 'repeats',
    ok: repeats.length === 0,
    label: 'Word choice',
    detail: repeats.length
      ? `Repeated often: ${repeats.map((r) => `${r.word} (${r.count})`).join(', ')}.`
      : 'No word is leaned on too heavily.',
  })
  return checks
}

/** The text sent to the tutor for feedback. */
export function feedbackPrompt(essay: Essay): string {
  const plan = essay.paragraphs
    .filter((p) => p.point.trim() || p.evidence.trim())
    .map(
      (p, i) =>
        `${i + 1}. ${p.point.trim()}${p.evidence.trim() ? ` (evidence: ${p.evidence.trim()})` : ''}`,
    )
    .join('\n')
  return [
    `Kind of piece: ${ESSAY_KIND_LABELS[essay.kind]}`,
    `What it is judged on: ${ESSAY_KIND_HINTS[essay.kind]}`,
    `Prompt: ${essay.prompt.trim() || 'not given'}`,
    essay.contention.trim() ? `Planned contention: ${essay.contention.trim()}` : '',
    plan ? `Planned paragraphs:\n${plan}` : '',
    `\nMy draft:\n${essay.draft.trim()}`,
  ]
    .filter(Boolean)
    .join('\n')
}
