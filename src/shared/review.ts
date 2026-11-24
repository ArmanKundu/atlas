/**
 * Spaced review of mistakes: a logged mistake comes back after 3 days; answered right it comes back
 * after 7, then 21; right a third time it counts as fixed. Wrong at any point starts again tomorrow.
 */

const DAY = 86_400_000
export const REVIEW_STEPS_DAYS = [3, 7, 21] as const

export interface ReviewState {
  status: 'open' | 'fixed'
  reviewDue: number | null
  reviewCount: number
}

export function reviewOutcome(count: number | null, correct: boolean, now: number): ReviewState {
  if (!correct) return { status: 'open', reviewDue: now + DAY, reviewCount: 0 }
  const next = (count ?? 0) + 1
  const days = REVIEW_STEPS_DAYS[next]
  if (days === undefined) return { status: 'fixed', reviewDue: null, reviewCount: next }
  return { status: 'open', reviewDue: now + days * DAY, reviewCount: next }
}

/** "in 3 days", "tomorrow", "today" for a review date. */
export function dueLabel(due: number | null, now: number): string {
  if (due === null) return 'not scheduled'
  const days = Math.ceil((due - now) / DAY)
  if (days <= 0) return 'due now'
  if (days === 1) return 'due tomorrow'
  return `due in ${days} days`
}
