import { COMMAND_TERMS } from '../paper/terms'

/**
 * The command-term drill: a definition with four terms to choose from, or a term with four
 * definitions. Each term sits in a Leitner box (0–4): a miss sends it back to box 0, a hit moves
 * it up one, and lower boxes come up far more often.
 */

export type Boxes = Record<string, number>

export interface DrillQuestion {
  term: string
  kind: 'pick-term' | 'pick-definition'
  prompt: string
  options: string[]
  answer: number
}

/** "find" and "write" are too close to "determine" and "state" to be fair questions. */
const LEFT_OUT = new Set(['find', 'write'])
export const TERMS = Object.keys(COMMAND_TERMS).filter((t) => !LEFT_OUT.has(t))
/** Pairs students mix up, offered together as distractors. */
const CONFUSABLE: string[][] = [
  ['describe', 'explain', 'outline', 'discuss'],
  ['compare', 'contrast', 'evaluate', 'analyse'],
  ['state', 'identify', 'name', 'list'],
  ['justify', 'explain', 'evaluate', 'suggest'],
  ['calculate', 'determine', 'solve', 'verify'],
  ['show that', 'prove', 'verify', 'justify'],
  ['sketch', 'draw', 'label', 'describe'],
]

const WEIGHT = [8, 5, 3, 2, 1]

function weighted<T>(items: T[], weightOf: (item: T) => number, random: () => number): T {
  const total = items.reduce((n, item) => n + weightOf(item), 0)
  let r = random() * total
  for (const item of items) {
    r -= weightOf(item)
    if (r <= 0) return item
  }
  return items[items.length - 1] as T
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j] as T, out[i] as T]
  }
  return out
}

/** The next question. `avoid` is the last term asked, so it never comes twice in a row. */
export function nextQuestion(
  boxes: Boxes,
  random: () => number = Math.random,
  avoid: string | null = null,
): DrillQuestion {
  const pool = TERMS.filter((t) => t !== avoid)
  const term = weighted(pool, (t) => WEIGHT[Math.min(4, boxes[t] ?? 0)] ?? 1, random)
  const near = CONFUSABLE.filter((g) => g.includes(term)).flat()
  const distractors: string[] = []
  for (const t of shuffle([...new Set(near)], random))
    if (t !== term && distractors.length < 3) distractors.push(t)
  for (const t of shuffle(TERMS, random))
    if (t !== term && !distractors.includes(t) && distractors.length < 3) distractors.push(t)
  const terms = shuffle([term, ...distractors], random)
  const answer = terms.indexOf(term)
  const kind = random() < 0.6 ? 'pick-term' : 'pick-definition'
  const definition = (t: string): string => COMMAND_TERMS[t] ?? ''
  return kind === 'pick-term'
    ? { term, kind, prompt: definition(term), options: terms, answer }
    : { term, kind, prompt: term, options: terms.map(definition), answer }
}

export function record(boxes: Boxes, term: string, correct: boolean): Boxes {
  return { ...boxes, [term]: correct ? Math.min(4, (boxes[term] ?? 0) + 1) : 0 }
}

/** Terms in the top box count as known. */
export function mastered(boxes: Boxes): number {
  return TERMS.filter((t) => (boxes[t] ?? 0) >= 4).length
}
