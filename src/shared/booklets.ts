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

const NAME = /^(?:Copy of\s+)?(?:VCE-)?([A-Z]{2}\d{2})\s*\[(\d+(?:\.\d+)*)\]\s*[-–]?\s*(.+)$/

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
  // Contour calls the week's class booklet a "Workbook" on some copies ("[1.1] … Workbook
  // Annotations"); only the [0.x] welcome workbook is a workbook of its own.
  const kind: BookletKind = rest.includes('homework')
    ? 'homework'
    : rest.includes('workshop')
      ? 'workshop'
      : rest.includes('workbook') && week.startsWith('0')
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

/**
 * The teaching week a booklet belongs to, the way Contour hands them out: class booklets,
 * class annotations and homework solutions are numbered [1.N], that week's workshop and its
 * annotations [0.N], and the welcome workbook sits before everything as week 0. Later blocks
 * ([2.N] …) keep their block number: "2.1".
 */
export function bookletWeek(guess: Pick<BookletGuess, 'week' | 'kind'>): string {
  if (guess.kind === 'workbook') return '0'
  const [block = 0, n] = guess.week.split('.').map(Number)
  if (n === undefined || Number.isNaN(n)) return String(block)
  return block <= 1 ? String(n) : `${block}.${n}`
}

/** The five slots of a Contour week, in the order they are used. */
export type BookletSlot =
  'class' | 'annotations' | 'homework' | 'workshop' | 'workshopAnnotations' | 'workbook'

export const SLOT_LABEL: Record<BookletSlot, string> = {
  class: 'Class booklet',
  annotations: 'Class annotations',
  homework: 'Homework solutions',
  workshop: 'Workshop',
  workshopAnnotations: 'Workshop annotations',
  workbook: 'Workbook',
}

export const SLOT_ORDER: BookletSlot[] = [
  'class',
  'annotations',
  'homework',
  'workshop',
  'workshopAnnotations',
  'workbook',
]

export function bookletSlot(guess: Pick<BookletGuess, 'kind' | 'solved'>): BookletSlot {
  if (guess.kind === 'class') return guess.solved ? 'annotations' : 'class'
  if (guess.kind === 'workshop') return guess.solved ? 'workshopAnnotations' : 'workshop'
  return guess.kind
}

export interface BookletWeekFolder<F extends BookletFile = BookletFile> {
  week: string
  /** The class booklet's title when there is one, else the workshop's. */
  title: string
  files: { slot: BookletSlot; file: F; guess: BookletGuess }[]
}

/** Groups booklets into Drive-style week folders: "Week 1 · Thermochemistry". */
export function weekFolders<F extends BookletFile>(files: F[]): BookletWeekFolder<F>[] {
  const map = new Map<string, BookletWeekFolder<F>>()
  for (const file of files) {
    const guess = classifyBooklet(file.name)
    if (!guess) continue
    const week = bookletWeek(guess)
    const folder = map.get(week) ?? { week, title: '', files: [] }
    const slot = bookletSlot(guess)
    if (!folder.files.some((f) => f.slot === slot)) folder.files.push({ slot, file, guess })
    if (guess.kind === 'class' || guess.kind === 'workbook' || !folder.title)
      folder.title = guess.title
    map.set(week, folder)
  }
  for (const f of map.values())
    f.files.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot))
  return [...map.values()].sort((a, b) => {
    const wa = weekOrder(a.week)
    const wb = weekOrder(b.week)
    for (let i = 0; i < Math.max(wa.length, wb.length); i++) {
      const d = (wa[i] ?? 0) - (wb[i] ?? 0)
      if (d) return d
    }
    return 0
  })
}

/** "Week 1 - Thermochemistry": also the folder name on disk. */
export function weekFolderName(folder: Pick<BookletWeekFolder, 'week' | 'title'>): string {
  const safe = folder.title.replace(/[/:\\]/g, '-').trim()
  return `Week ${folder.week}${safe ? ` - ${safe}` : ''}`
}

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

/* ---------- The Contour library tree (D-088) ---------- */

export type ContourSection = 'class' | 'workshop'
export type ContourCopy = 'blank' | 'annotated'

/** Where a file sits: Unit › Week › Class notes or Workshops › Blank or Annotated. */
export interface ContourPlace {
  kind: 'booklet' | 'databook' | 'notes'
  unit: 3 | 4 | null
  week: string | null
  section: ContourSection | null
  copy: ContourCopy | null
}

export const SECTION_LABEL: Record<ContourSection, string> = {
  class: 'Class notes',
  workshop: 'Workshops',
}
export const COPY_LABEL: Record<ContourCopy, string> = { blank: 'Blank', annotated: 'Annotated' }

/**
 * Contour numbers each term's booklets [1.N], [2.N] … and their workshops [0.N]. Terms 1–2 teach
 * Unit 3 and terms 3–4 Unit 4; workshops and the welcome workbook sit with Unit 3 unless a file
 * is moved by hand.
 */
export function contourPlace(fileName: string): ContourPlace {
  const guess = classifyBooklet(fileName)
  if (!guess) {
    const databook = /data\s*-?\s*book/i.test(fileName)
    return {
      kind: databook ? 'databook' : 'notes',
      unit: null,
      week: null,
      section: null,
      copy: null,
    }
  }
  const block = Number(guess.week.split('.')[0] ?? 0)
  const section: ContourSection = guess.kind === 'workshop' ? 'workshop' : 'class'
  return {
    kind: 'booklet',
    unit: block >= 3 ? 4 : 3,
    week: bookletWeek(guess),
    section,
    copy: guess.solved || guess.kind === 'homework' ? 'annotated' : 'blank',
  }
}

/** A hand correction, kept per file: any field set wins over what the name says. */
export type PlaceOverride = Partial<ContourPlace>

export interface ContourFile<F extends BookletFile = BookletFile> {
  file: F
  place: ContourPlace
  guess: BookletGuess | null
  /** "Week 1 - Thermochemistry" titles come from the class booklet of that week. */
}

export function placeFiles<F extends BookletFile>(
  files: F[],
  overrides: Record<string, PlaceOverride> = {},
): ContourFile<F>[] {
  return files.map((file) => ({
    file,
    place: { ...contourPlace(file.name), ...(overrides[file.id] ?? {}) },
    guess: classifyBooklet(file.name),
  }))
}

/** The week's title: its class booklet's, else its workshop's, else any file's. */
export function weekTitle(files: ContourFile[], unit: number, week: string): string {
  const inWeek = files.filter((f) => f.place.unit === unit && f.place.week === week && f.guess)
  const pick =
    inWeek.find((f) => f.place.section === 'class' && f.guess?.kind !== 'homework') ??
    inWeek.find((f) => f.place.section === 'workshop') ??
    inWeek[0]
  return pick?.guess?.title ?? ''
}

export const sortWeeks = (a: string, b: string): number => {
  const wa = weekOrder(a)
  const wb = weekOrder(b)
  for (let i = 0; i < Math.max(wa.length, wb.length); i++) {
    const d = (wa[i] ?? 0) - (wb[i] ?? 0)
    if (d) return d
  }
  return 0
}

/** "Unit 3/Week 1 - Thermochemistry/Class notes/Blank": the sorted copy's folder for a file. */
export function placeFolder(place: ContourPlace, title: string): string {
  if (place.kind === 'databook') return 'Data book'
  if (place.kind === 'notes' || !place.unit || !place.week) return 'Notes'
  const safe = title.replace(/[/:\\]/g, '-').trim()
  return [
    `Unit ${place.unit}`,
    `Week ${place.week}${safe ? ` - ${safe}` : ''}`,
    SECTION_LABEL[place.section ?? 'class'],
    COPY_LABEL[place.copy ?? 'blank'],
  ].join('/')
}
