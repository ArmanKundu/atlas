/**
 * The grade tracker's maths: a weighted result from the marks so far, what it becomes with
 * "what if" scores on the ones still to come, and the average needed on those to reach a goal.
 *
 * Weights are shares of the subject's final result (any unit: they are normalised). An
 * assessment without a weight counts as weight 1, so a plain list of tests still averages.
 */

export interface GradeItem {
  id: string
  score: number | null
  max: number | null
  weight: number | null
}

export interface GradeSummary {
  /** Weighted percentage of the marked items, or null when none are marked yet. */
  current: number | null
  /** With the what-if scores filled in for the unmarked items (marked items as they are). */
  projected: number | null
  /** Share of the total weight already marked, 0–1. */
  done: number
  /** Average percentage needed on the unmarked items to reach `goal`, or null without a goal. */
  needed: number | null
  /** The goal is out of reach even with full marks on everything left. */
  outOfReach: boolean
  /** The goal is already secured even with zero on everything left. */
  secured: boolean
}

const weightOf = (item: GradeItem): number =>
  item.weight !== null && Number.isFinite(item.weight) && item.weight > 0 ? item.weight : 1

/** The item's mark as a percentage, or null if it is not marked yet. */
export function percentOf(item: GradeItem): number | null {
  if (item.score === null || item.max === null || !(item.max > 0)) return null
  return Math.max(0, Math.min(100, (item.score / item.max) * 100))
}

const round = (n: number): number => Math.round(n * 10) / 10

/**
 * `whatIf` holds a percentage for some unmarked items; any unmarked item without one is
 * projected at the current average (or 0 if nothing is marked yet).
 */
export function summarise(
  items: GradeItem[],
  whatIf: Record<string, number> = {},
  goal: number | null = null,
): GradeSummary {
  let total = 0
  let markedWeight = 0
  let markedPoints = 0
  for (const item of items) {
    const w = weightOf(item)
    total += w
    const pct = percentOf(item)
    if (pct !== null) {
      markedWeight += w
      markedPoints += w * pct
    }
  }
  const current = markedWeight > 0 ? markedPoints / markedWeight : null
  const remaining = total - markedWeight
  let projectedPoints = markedPoints
  for (const item of items) {
    if (percentOf(item) !== null) continue
    const guess = whatIf[item.id] ?? current ?? 0
    projectedPoints += weightOf(item) * Math.max(0, Math.min(100, guess))
  }
  const projected =
    total > 0 && (markedWeight > 0 || items.some((i) => whatIf[i.id] !== undefined))
      ? projectedPoints / total
      : null

  let needed: number | null = null
  let outOfReach = false
  let secured = false
  if (goal !== null && total > 0) {
    const gap = goal * total - markedPoints
    if (remaining <= 0) {
      needed = null
      secured = current !== null && current >= goal
      outOfReach = !secured
    } else {
      const raw = gap / remaining
      needed = round(Math.max(0, raw))
      outOfReach = raw > 100
      secured = raw <= 0
    }
  }
  return {
    current: current === null ? null : round(current),
    projected: projected === null ? null : round(projected),
    done: total > 0 ? markedWeight / total : 0,
    needed,
    outOfReach,
    secured,
  }
}

export interface TimeVsResult {
  subjectId: string
  hours: number
  result: number | null
}

/** Hours studied per subject next to its current result, for the "time and results" chart. */
export function timeVsResults(
  subjectIds: string[],
  sessions: { subjectId: string | null; seconds: number }[],
  results: Record<string, number | null>,
): TimeVsResult[] {
  const seconds = new Map<string, number>()
  for (const s of sessions)
    if (s.subjectId) seconds.set(s.subjectId, (seconds.get(s.subjectId) ?? 0) + s.seconds)
  return subjectIds.map((id) => ({
    subjectId: id,
    hours: Math.round(((seconds.get(id) ?? 0) / 3600) * 10) / 10,
    result: results[id] ?? null,
  }))
}

/**
 * The subject that would most likely gain from more time: a result below the others' average
 * with fewer hours than average. Null when no subject stands out or there is too little data.
 */
export function needsTime(rows: TimeVsResult[]): string | null {
  const marked = rows.filter((r) => r.result !== null)
  if (marked.length < 2) return null
  const avgResult = marked.reduce((n, r) => n + (r.result ?? 0), 0) / marked.length
  const avgHours = marked.reduce((n, r) => n + r.hours, 0) / marked.length
  const candidates = marked
    .filter((r) => (r.result ?? 0) < avgResult && r.hours < avgHours)
    .sort((a, b) => (a.result ?? 0) - (b.result ?? 0))
  return candidates[0]?.subjectId ?? null
}
