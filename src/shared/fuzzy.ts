/**
 * Forgiving word search for the question bank: every word of the query has to turn up in the
 * text, as a prefix ("integ" finds "integration"), or with one typo for words of five letters or
 * more ("equilibrum"). Scores 0–100, where exact words count more than prefixes and typos.
 */

const STOP = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'on', 'and', 'or', 'is', 'for', 'with'])

/** Lower-case words of a text, without Markdown, LaTeX commands or punctuation. */
export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\\[a-z]+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 0)
}

/** True when a and b are at most one edit apart (insert, delete or substitute). */
function oneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else {
      i++
      j++
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

/** An index of a text's words, built once and searched many times. */
export interface WordIndex {
  exact: Set<string>
  list: string[]
}

export function indexWords(text: string): WordIndex {
  const exact = new Set(words(text))
  return { exact, list: [...exact] }
}

/** How well the query matches the indexed text, 0–100 (0 means some word is missing). */
export function fuzzyScore(query: string, index: WordIndex): number {
  const terms = words(query).filter((w) => !STOP.has(w))
  if (!terms.length) return 0
  let total = 0
  for (const term of terms) {
    if (index.exact.has(term)) {
      total += 1
      continue
    }
    if (term.length >= 3 && index.list.some((w) => w.startsWith(term))) {
      total += 0.8
      continue
    }
    if (term.length >= 5 && index.list.some((w) => oneEdit(w, term))) {
      total += 0.6
      continue
    }
    return 0
  }
  return Math.round((total / terms.length) * 100)
}
