/**
 * "Study next": a short ranked list of what to do now, from what is due (mistakes, flashcards),
 * what is coming up (exams, SACs) and which subjects have had little time this week.
 */

const DAY = 86_400_000

export interface StudyNextInput {
  now: number
  dueCards: number
  dueMistakes: number
  subjects: { id: string; name: string; examDates: { label: string; date: number }[] }[]
  /** Seconds studied this week per subject id. */
  weekBySubject: Record<string, number>
  events: { title: string; kind: string; startsAt: number; subjectId: string | null }[]
}

export interface StudyNextItem {
  id: string
  title: string
  reason: string
  to: string
  subjectId: string | null
  score: number
}

function hours(seconds: number): string {
  if (seconds < 60) return 'nothing yet this week'
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  return `${h ? `${h} h ` : ''}${m ? `${m} min` : ''}`.trim() + ' this week'
}

export function studyNext(input: StudyNextInput, limit = 4): StudyNextItem[] {
  const { now } = input
  const items: StudyNextItem[] = []
  const weekMax = Math.max(1, ...input.subjects.map((s) => input.weekBySubject[s.id] ?? 0))

  if (input.dueMistakes > 0)
    items.push({
      id: 'mistakes',
      title: `Review ${input.dueMistakes} mistake${input.dueMistakes === 1 ? '' : 's'}`,
      reason: 'Due today. Fixing old mistakes is the fastest way to gain marks.',
      to: '/questions?tab=mistakes',
      subjectId: null,
      score: 85 + Math.min(10, input.dueMistakes),
    })
  if (input.dueCards > 0)
    items.push({
      id: 'cards',
      title: `Review ${input.dueCards} flashcard${input.dueCards === 1 ? '' : 's'}`,
      reason: 'Due for spaced review. A few minutes keeps them from slipping.',
      to: '/flashcards',
      subjectId: null,
      score: 55 + Math.min(25, Math.floor(input.dueCards / 2)),
    })

  for (const e of input.events) {
    if (e.kind !== 'sac' && e.kind !== 'exam') continue
    const days = Math.ceil((e.startsAt - now) / DAY)
    if (days < 0 || days > 14) continue
    items.push({
      id: `event-${e.title}-${e.startsAt}`,
      title: `Prepare for ${e.title}`,
      reason: days === 0 ? 'Today.' : days === 1 ? 'Tomorrow.' : `In ${days} days.`,
      to: e.subjectId ? `/subjects/${e.subjectId}` : '/planner',
      subjectId: e.subjectId,
      score: 95 - days * 3,
    })
  }

  for (const s of input.subjects) {
    const seconds = input.weekBySubject[s.id] ?? 0
    // Less time this week than the most-studied subject lifts it, up to 20 points.
    const neglect = Math.round(20 * (1 - seconds / weekMax))
    const exam = s.examDates.filter((x) => x.date >= now - DAY).sort((a, b) => a.date - b.date)[0]
    if (exam) {
      const days = Math.max(0, Math.ceil((exam.date - now) / DAY))
      if (days <= 60)
        items.push({
          id: `subject-${s.id}`,
          title: `Revise ${s.name}`,
          reason: `${exam.label} in ${days} day${days === 1 ? '' : 's'} · ${hours(seconds)}`,
          to: `/subjects/${s.id}`,
          subjectId: s.id,
          score: 70 - days + neglect,
        })
      continue
    }
    if (neglect >= 10)
      items.push({
        id: `subject-${s.id}`,
        title: `Catch up on ${s.name}`,
        reason: hours(seconds),
        to: `/subjects/${s.id}`,
        subjectId: s.id,
        score: 20 + neglect,
      })
  }

  return items.sort((a, b) => b.score - a.score).slice(0, limit)
}
