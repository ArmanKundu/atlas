/**
 * "Plan my week": fills free time in the rest of a week with 45-minute study blocks. Weekdays use
 * 4–8 pm (two blocks), weekends 10 am–5 pm (three blocks). Subjects get blocks in proportion to
 * need: a nearer exam or SAC, and less study so far this week, both mean more blocks.
 */

const DAY = 86_400_000
const BLOCK_MIN = 45
const GAP_MIN = 15

export interface PlanSubject {
  id: string
  name: string
  /** Next exam or SAC date for the subject, if any. */
  nextAssessment: number | null
  /** Seconds already studied this week. */
  weekSeconds: number
}

export interface PlanInput {
  /** Local midnight of the Monday the week starts on. */
  weekStart: number
  now: number
  subjects: PlanSubject[]
  /** Events already on the calendar (anything that takes the time). */
  busy: { startsAt: number; endsAt: number }[]
}

export interface PlannedBlock {
  subjectId: string
  title: string
  startsAt: number
  endsAt: number
}

/** How much a subject needs time this week, at least 1. */
export function needWeight(s: PlanSubject, now: number, maxWeekSeconds: number): number {
  let w = 1
  if (s.nextAssessment !== null) {
    const days = (s.nextAssessment - now) / DAY
    if (days >= 0 && days <= 7) w += 3
    else if (days > 7 && days <= 21) w += 2
    else if (days > 21 && days <= 60) w += 1
  }
  if (maxWeekSeconds > 0) w += 1 - s.weekSeconds / maxWeekSeconds
  return w
}

/** Free start times for blocks on one day, given what is already booked. */
function slotsFor(day: Date, now: number, busy: { startsAt: number; endsAt: number }[]): number[] {
  const weekend = day.getDay() === 0 || day.getDay() === 6
  const [fromHour, toHour, want] = weekend ? [10, 17, 3] : [16, 20, 2]
  const out: number[] = []
  const t = new Date(day)
  t.setHours(fromHour, 0, 0, 0)
  const end = new Date(day)
  end.setHours(toHour, 0, 0, 0)
  let start = t.getTime()
  while (out.length < want && start + BLOCK_MIN * 60_000 <= end.getTime()) {
    const stop = start + BLOCK_MIN * 60_000
    const clash = busy.some((b) => b.startsAt < stop && b.endsAt > start)
    if (start >= now && !clash) {
      out.push(start)
      start = stop + GAP_MIN * 60_000
    } else start += 15 * 60_000
  }
  return out
}

export function autoPlan(input: PlanInput): PlannedBlock[] {
  if (!input.subjects.length) return []
  const maxWeek = Math.max(0, ...input.subjects.map((s) => s.weekSeconds))
  const weights = input.subjects.map((s) => needWeight(s, input.now, maxWeek))
  const slots: number[] = []
  for (let i = 0; i < 7; i++) {
    const day = new Date(input.weekStart)
    day.setDate(day.getDate() + i)
    slots.push(...slotsFor(day, input.now, input.busy))
  }
  // Hand out slots one at a time to the subject furthest behind its fair share.
  const given = input.subjects.map(() => 0)
  const total = weights.reduce((n, w) => n + w, 0)
  const blocks: PlannedBlock[] = []
  let lastDay = ''
  let lastSubject = -1
  slots.forEach((start, n) => {
    const dayKey = new Date(start).toDateString()
    let best = -1
    let bestGap = -Infinity
    input.subjects.forEach((_, i) => {
      // Avoid the same subject twice in a row on one day when there is a choice.
      if (i === lastSubject && dayKey === lastDay && input.subjects.length > 1) return
      const gap = ((weights[i] ?? 1) / total) * (n + 1) - (given[i] ?? 0)
      if (gap > bestGap) {
        bestGap = gap
        best = i
      }
    })
    const subject = input.subjects[best]
    if (!subject) return
    given[best] = (given[best] ?? 0) + 1
    lastDay = dayKey
    lastSubject = best
    blocks.push({
      subjectId: subject.id,
      title: `Study: ${subject.name}`,
      startsAt: start,
      endsAt: start + BLOCK_MIN * 60_000,
    })
  })
  return blocks
}
