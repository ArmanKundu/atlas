// How hard a VCAA question was, from its examiner report's statistics.
//
// Multiple choice: score = % of students who chose the right answer.
// Written: score = ½ × (state average ÷ marks available × 100) + ½ × (% of students on full marks),
// summed over the question's parts (full marks weighted by each part's marks). Counting full marks
// as well as the average separates questions most students half-answer from ones most nail.
//
//   score ≥ 70  → easy:   "must be able to do"      (1 flame)
//   40 – 70     → medium: "most likely to expect"   (2 flames)
//   score < 40  → hard:   "genuinely hard"          (3 flames)

export const EASY_AT = 70
export const HARD_BELOW = 40

export function band(score) {
  if ((score ?? null) === null || !Number.isFinite(score)) return null
  return score >= EASY_AT ? 'easy' : score < HARD_BELOW ? 'hard' : 'medium'
}

/**
 * @param {{ qtype: string, answer?: string, pct?: Record<string, number>,
 *   parts: { marks: number | null, stats?: { labels: string[], pct: number[] } | null }[] }} q
 * @returns {{ average: number | null, fullPct: number | null, score: number | null, difficulty: string | null }}
 */
export function difficultyOf(q) {
  if (q.qtype === 'mc' || (q.answer && q.pct)) {
    const right = q.answer && q.pct ? q.pct[q.answer] : undefined
    if ((right ?? null) === null)
      return { average: null, fullPct: null, score: null, difficulty: null }
    return { average: right, fullPct: right, score: right, difficulty: band(right) }
  }
  let avg = 0
  let max = 0
  let full = 0
  for (const p of q.parts) {
    const s = p.stats
    if (!s || s.pct.length < 3) continue
    const top = Number(s.labels[s.labels.length - 2])
    if (!Number.isFinite(top) || top <= 0) continue
    avg += s.pct[s.pct.length - 1] ?? 0
    full += (s.pct[s.pct.length - 2] ?? 0) * top
    max += top
  }
  if (!max) return { average: null, fullPct: null, score: null, difficulty: null }
  const fullPct = full / max
  const score = Math.round((50 * (avg / max) + 0.5 * fullPct) * 10) / 10
  return {
    average: Math.round(avg * 100) / 100,
    fullPct: Math.round(fullPct * 10) / 10,
    score,
    difficulty: band(score),
  }
}
