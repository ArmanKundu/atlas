/**
 * Contour booklets (D-086): recognising them by file name and pairing each blank booklet with
 * its solved copy, so a week's homework or workshop opens in the paper workspace with the
 * solutions one tab away, like a past paper and its report.
 *
 * Names look like "CH34 [1.2] - Energy Calculations & Enthalpy - Homework - Solutions.pdf" or
 * "CH34 [1.2] - Energy Calculations & Enthalpy - Class Annotations (Mastery).pdf".
 */

export type BookletKind = 'class' | 'homework' | 'workshop' | 'workbook'

export interface BookletFile {
  id: string
  name: string
  subjectId: string | null
}

export interface BookletGuess {
  code: string
  /** "1.2": Contour's unit-week number. */
  week: string
  title: string
  kind: BookletKind
  /** Solutions, annotations or a worked copy rather than the blank booklet. */
  solved: boolean
}

export const BOOKLET_KIND_LABEL: Record<BookletKind, string> = {
  class: 'Class booklet',
  homework: 'Homework',
  workshop: 'Workshop',
  workbook: 'Workbook',
}

/** Contour subject codes and the subject keys in papers.ts. */
const CODE_SUBJECT: Record<string, string> = {
  CH: 'chemistry',
  BI: 'biology',
  MM: 'methods',
  SM: 'specialist',
  GM: 'general',
  PH: 'physics',
  EN: 'english',
}

const NAME = /^([A-Z]{2}\d{2})\s*\[(\d+(?:\.\d+)*)\]\s*[-–]\s*(.+)$/

export function classifyBooklet(fileName: string): BookletGuess | null {
  const base = fileName.replace(/\.pdf$/i, '').trim()
  const m = NAME.exec(base)
  if (!m) return null
  const [, code = '', week = '', body = ''] = m
  const pieces = body.split(/\s+[-–]\s+/)
  // The title is everything before the first piece that names the kind of booklet.
  const at = pieces.findIndex((p) => /\b(class|homework|workshop|workbook)\b/i.test(p))
  if (at < 1) return null
  const title = pieces.slice(0, at).join(' - ').trim()
  const rest = pieces.slice(at).join(' ').toLowerCase()
  const kind: BookletKind = rest.includes('homework')
    ? 'homework'
    : rest.includes('workshop')
      ? 'workshop'
      : rest.includes('workbook')
        ? 'workbook'
        : 'class'
  return {
    code,
    week,
    title,
    kind,
    solved: /solution|annotat|answer|worked/.test(rest),
  }
}

export function bookletSubjectKey(code: string): string | null {
  return CODE_SUBJECT[code.slice(0, 2).toUpperCase()] ?? null
}

export interface BookletPair {
  key: string
  code: string
  week: string
  title: string
  kind: BookletKind
  subjectKey: string | null
  /** The blank booklet, or the solved copy when that is all there is. */
  paper: BookletFile
  solutions: BookletFile | null
}

/** "[1.2] Energy Calculations & Enthalpy · Homework" */
export function bookletTitle(pair: Pick<BookletPair, 'week' | 'title' | 'kind'>): string {
  return `[${pair.week}] ${pair.title} · ${BOOKLET_KIND_LABEL[pair.kind]}`
}

const weekOrder = (w: string): number[] => w.split('.').map(Number)

/** Pairs blank and solved booklets of the same week and kind, sorted by week. */
export function pairBooklets(files: BookletFile[]): BookletPair[] {
  const groups = new Map<
    string,
    { guess: BookletGuess; blank: BookletFile | null; solved: BookletFile | null }
  >()
  for (const file of files) {
    const guess = classifyBooklet(file.name)
    if (!guess) continue
    const key = `${guess.code}|${guess.week}|${guess.kind}`
    const group = groups.get(key) ?? { guess, blank: null, solved: null }
    if (guess.solved) group.solved ??= file
    else group.blank ??= file
    groups.set(key, group)
  }
  const out: BookletPair[] = []
  for (const [key, g] of groups) {
    const paper = g.blank ?? g.solved
    if (!paper) continue
    out.push({
      key,
      code: g.guess.code,
      week: g.guess.week,
      title: g.guess.title,
      kind: g.guess.kind,
      subjectKey: bookletSubjectKey(g.guess.code),
      paper,
      solutions: g.blank ? g.solved : null,
    })
  }
  const kinds: BookletKind[] = ['class', 'homework', 'workshop', 'workbook']
  return out.sort((a, b) => {
    const wa = weekOrder(a.week)
    const wb = weekOrder(b.week)
    for (let i = 0; i < Math.max(wa.length, wb.length); i++) {
      const d = (wa[i] ?? 0) - (wb[i] ?? 0)
      if (d) return d
    }
    return kinds.indexOf(a.kind) - kinds.indexOf(b.kind)
  })
}
