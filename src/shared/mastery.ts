/**
 * Mastery per topic, from practice: the latest attempt on each question tagged with the topic.
 * "Mastered" needs at least three questions done and an average of 80% or more.
 */

export type MasteryLevel = 'none' | 'learning' | 'getting-there' | 'mastered'

export const MASTERY_LABELS: Record<MasteryLevel, string> = {
  none: 'Not practised',
  learning: 'Learning',
  'getting-there': 'Getting there',
  mastered: 'Mastered',
}

export interface TopicMastery {
  topicId: string
  /** Average of the latest attempt on each question, 0–100, or null with none. */
  percent: number | null
  /** Questions attempted at least once. */
  done: number
  /** Questions tagged with the topic. */
  total: number
  level: MasteryLevel
}

export function topicMastery(
  topicIds: string[],
  questions: { id: string; topicIds: string[] }[],
  attempts: { questionId: string; score: number | null; max: number | null; createdAt: number }[],
): Map<string, TopicMastery> {
  // Latest marked attempt per question.
  const latest = new Map<string, { percent: number; at: number }>()
  for (const a of attempts) {
    if (a.score === null || a.max === null || !(a.max > 0)) continue
    const percent = Math.max(0, Math.min(100, (a.score / a.max) * 100))
    const prev = latest.get(a.questionId)
    if (!prev || a.createdAt > prev.at) latest.set(a.questionId, { percent, at: a.createdAt })
  }
  const out = new Map<string, TopicMastery>()
  for (const topicId of topicIds) {
    const tagged = questions.filter((q) => q.topicIds.includes(topicId))
    const scores = tagged.flatMap((q) => latest.get(q.id)?.percent ?? [])
    const percent = scores.length
      ? Math.round(scores.reduce((n, s) => n + s, 0) / scores.length)
      : null
    const level: MasteryLevel =
      percent === null
        ? 'none'
        : percent >= 80 && scores.length >= 3
          ? 'mastered'
          : percent >= 50
            ? 'getting-there'
            : 'learning'
    out.set(topicId, { topicId, percent, done: scores.length, total: tagged.length, level })
  }
  return out
}
