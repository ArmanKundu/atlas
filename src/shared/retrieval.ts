/**
 * When the chat looks in the student's library, and which pages it keeps (D-076). Before this,
 * every message pulled the six best full-text matches, so a question about tuition times came
 * back with chips for unrelated exams.
 */

/** Helpers whose questions are about time, not course content. */
const PLANNING_HELPERS = new Set(['planner', 'calendar'])

/**
 * Planner, timetable, Compass and app questions: the library has nothing to add. Kept narrow on
 * purpose: a miss only costs prompt space, since chips are limited to what the answer cites.
 */
const SCHEDULE =
  /\b(calendar|timetable|schedule|planner|tuition|tutor(ing)?|class(es)? (on|at|every)|lesson times?|every (mon|tue|wed|thu|fri|sat|sun)|(mon|tues|wednes|thurs|fri|satur|sun)days?|weekly|fortnightly|remind(er)?|appointment|event|compass|sync|resync|re-sync|due (date|this|next|on)|what('s| is) due|free time|study block|plan my (week|day)|\d{1,2}(:\d{2})?\s?(am|pm)|settings?|dark mode|notification|sign ?in|log ?in|install|update atlas|how do i use atlas)\b/i

/** Words that mean the student wants course content, even in a planning message. */
const CONTENT =
  /\b(explain|why does|how does|what is the (formula|definition|difference)|define|derive|prove|solve|calculate|example question|past (exam|paper)|exam question|examiner|study design|dot ?point|worked solution|practice question|marking|mark (this|my))\b/i

/** Whether a message should search the student's library at all. */
export function wantsLibrary(question: string, helper: string | null): boolean {
  if (CONTENT.test(question)) return true
  if (helper && PLANNING_HELPERS.has(helper)) return false
  return !SCHEDULE.test(question)
}

/** A rough stem, so "integrals" and "integration" count as the same word. */
const stem = (word: string): string => word.toLowerCase().slice(0, 6)

/**
 * Keeps pages that share enough of the question's words to be on topic: at least two distinct
 * words, or the only word when the question has one. A page that matched only "exam" or "week"
 * is dropped.
 */
export function onTopic<T extends { text: string }>(rows: readonly T[], words: string[]): T[] {
  const stems = [...new Set(words.map(stem))]
  if (!stems.length) return []
  const need = Math.min(2, stems.length)
  return rows.filter((row) => {
    const lower = row.text.toLowerCase()
    const tokens = new Set(lower.split(/[^\p{L}\p{N}]+/u).map(stem))
    return stems.filter((s) => tokens.has(s)).length >= need
  })
}

/** The [n] numbers an answer cites: "[2]", "[1, 3]", "[1][4]", "[2-3]". */
export function citedNumbers(text: string): Set<number> {
  const out = new Set<number>()
  for (const match of text.matchAll(/\[(\d{1,2}(?:\s*[,–-]\s*\d{1,2})*)\]/g)) {
    for (const part of (match[1] ?? '').split(',')) {
      const range = part.split(/[–-]/).map((n) => Number(n.trim()))
      const [a, b] = [range[0], range[1] ?? range[0]]
      if (a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) continue
      for (let n = Math.min(a, b); n <= Math.max(a, b) && n - a < 20; n++) out.add(n)
    }
  }
  return out
}

/**
 * The sources an answer actually used: the ones it cites by number. An answer that cites none
 * shows none (it was not built on the library).
 */
export function citedSources<T extends { n: number }>(text: string, sources: readonly T[]): T[] {
  // Fenced blocks (action cards, whiteboards) are not prose: "[1]" in JSON is not a citation.
  const prose = text.replace(/```[\s\S]*?(```|$)/g, ' ')
  const cited = citedNumbers(prose)
  return sources.filter((s) => cited.has(s.n))
}
