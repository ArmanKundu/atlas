import type { SUBJECT_COLOURS } from './models'

/**
 * The colour a planner event wears: its subject's colour when it has one, so every class of a
 * subject matches the sidebar. Events without a subject each get their own colour (tuition,
 * piano, sport), picked from the colours no subject uses, the same one every week. SACs and
 * exams without a subject are red; study blocks without one are blue.
 */

type SubjectColour = (typeof SUBJECT_COLOURS)[number]

/** Colours for events with no subject, in an order that keeps neighbours apart. */
const SPARE: SubjectColour[] = ['purple', 'teal', 'pink', 'orange', 'green', 'yellow', 'blue']

const normal = (title: string): string => title.toLowerCase().replace(/\s+/g, ' ').trim()

function hash(text: string): number {
  let h = 0
  for (const ch of normal(text)) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h)
}

/**
 * A colour for each distinct title, all different while colours last, skipping colours that
 * subjects use (if that leaves too few, all spare colours are used). Titles are taken in
 * alphabetical order, so the same set of titles always gets the same colours.
 */
export function spareColours(
  titles: readonly string[],
  used: readonly SubjectColour[] = [],
): Map<string, SubjectColour> {
  const names = [...new Set(titles.map(normal))].sort()
  const free = SPARE.filter((c) => !used.includes(c) && c !== 'blue')
  const palette = free.length >= Math.min(names.length, 3) ? free : SPARE
  return new Map(names.map((name, i) => [name, palette[i % palette.length] ?? 'purple']))
}

export function eventColour(input: {
  title: string
  kind: string
  subjectColour?: SubjectColour | null
  /** From spareColours, over the events on screen. */
  spare?: Map<string, SubjectColour>
}): SubjectColour {
  if (input.subjectColour) return input.subjectColour
  if (input.kind === 'sac' || input.kind === 'exam') return 'red'
  if (input.kind === 'study_block') return 'blue'
  return (
    input.spare?.get(normal(input.title)) ?? SPARE[hash(input.title) % SPARE.length] ?? 'purple'
  )
}
