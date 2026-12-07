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
  /** Its path inside the linked folder ("Unit 3/Week 1/Class Notes/Blank/x.pdf"), if it came from one. */
  path?: string | null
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
  const base = fileName.replace(/(\.pdf)+$/i, '').trim()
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

/* ---------- The Contour library tree (D-088, D-090) ---------- */

export type ContourSection = 'class' | 'workshop'
/**
 * The copies of one booklet: the blank handout, the homework solutions (class booklets only),
 * the tutor's annotated copy and the student's own re-annotated copy.
 */
export type ContourCopy = 'blank' | 'homework' | 'tutor' | 'mine'

/** Where a file sits: Unit › Week › Class notes or Workshops, and which copy it is. */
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
export const COPY_LABEL: Record<ContourCopy, string> = {
  blank: 'Blank',
  homework: 'Homework solutions',
  tutor: 'Tutor',
  mine: 'Mine',
}
/** Class booklets have all four copies; workshops have no homework. */
export const SECTION_COPIES: Record<ContourSection, ContourCopy[]> = {
  class: ['blank', 'homework', 'tutor', 'mine'],
  workshop: ['blank', 'tutor', 'mine'],
}

/**
 * Which copy a file is, by the end of its name: "(Arman)" or "Copy of …" is the student's own,
 * "Homework - Solutions" the homework answers, "Annotations" (or "Mastery") the tutor's, and
 * nothing extra the blank booklet.
 */
export function copyFromName(fileName: string): ContourCopy {
  const n = fileName.replace(/(\.pdf)+$/i, '').toLowerCase()
  if (/\((arman|mine|me)\)|\bmy (own )?annotations?\b/.test(n)) return 'mine'
  if (/\b(solutions?|answers)\b/.test(n)) return 'homework'
  if (/\b(annotat\w*|mastery|worked)\b/.test(n)) return 'tutor'
  if (/^copy of\s/.test(n)) return 'mine'
  return 'blank'
}

/** Which booklet (Class or Workshop) and which copy a file is, from its name alone. */
export function slotFromName(fileName: string): { section: ContourSection; copy: ContourCopy } {
  const guess = classifyBooklet(fileName)
  const section: ContourSection = guess?.kind === 'workshop' ? 'workshop' : 'class'
  const named = guess ? (contourPlace(fileName).copy ?? 'blank') : copyFromName(fileName)
  return { section, copy: section === 'workshop' && named === 'homework' ? 'tutor' : named }
}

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
  const copy = guess.kind === 'homework' ? 'homework' : copyFromName(fileName)
  return {
    kind: 'booklet',
    unit: block >= 3 ? 4 : 3,
    week: bookletWeek(guess),
    section,
    // A workshop has no homework copy: its "solutions" are the tutor's.
    copy: section === 'workshop' && copy === 'homework' ? 'tutor' : copy,
  }
}

/** A hand correction, kept per file: any field set wins over what the name says. */
export type PlaceOverride = Partial<Omit<ContourPlace, 'copy'>> & {
  /** "annotated" is how v0.5.14 stored any non-blank copy; the name then says which. */
  copy?: ContourCopy | 'annotated' | null
}

export interface ContourFile<F extends BookletFile = BookletFile> {
  file: F
  place: ContourPlace
  guess: BookletGuess | null
}

/**
 * What the folders a file sits in say about its place: a Drive folder the student already
 * sorted ("Unit 3/Week 1/Class Notes/Annotated/…") beats a guess from the file name. Folders
 * are optional: "Unit 3/Week 1/x.pdf" is enough, the name says the rest.
 */
export function placeFromPath(path: string | null | undefined): PlaceOverride {
  const parts = (path ?? '').split(/[/\\]/).filter(Boolean).slice(0, -1)
  const out: PlaceOverride = {}
  for (const raw of parts) {
    const part = raw.trim()
    let m: RegExpMatchArray | null
    if ((m = part.match(/^unit\s*([34])\b/i))) out.unit = Number(m[1]) as 3 | 4
    else if ((m = part.match(/^week\s*(\d+(?:\.\d+)*)/i))) out.week = m[1] ?? null
    else if (/^class/i.test(part)) out.section = 'class'
    else if (/^workshops?\b/i.test(part)) out.section = 'workshop'
    else if (/^(annotated|solutions?|answers|mastery)\b/i.test(part)) out.copy = 'annotated'
    else if (/^blank\b/i.test(part)) out.copy = 'blank'
    else if (/data\s*-?\s*book/i.test(part)) out.kind = 'databook'
    else if (/notes\b/i.test(part)) out.kind = 'notes'
  }
  if (out.unit || out.week || out.section || out.copy) out.kind = 'booklet'
  if (out.kind && out.kind !== 'booklet') {
    return { kind: out.kind, unit: null, week: null, section: null, copy: null }
  }
  return out
}

/** "annotated" from an old override or an Annotated folder: the name says which copy. */
function resolveCopy(
  copy: PlaceOverride['copy'],
  byName: ContourCopy | null,
): ContourCopy | null | undefined {
  if (copy !== 'annotated') return copy
  return byName && byName !== 'blank' ? byName : 'mine'
}

/** Name guess, then the folders it sits in, then the student's own corrections. */
export function placeFile(file: BookletFile, override?: PlaceOverride): ContourPlace {
  const byName = contourPlace(file.name)
  const nameCopy = byName.kind === 'booklet' ? byName.copy : copyFromName(file.name)
  const { copy: pathCopy, ...byPath } = placeFromPath(file.path)
  let place: ContourPlace = { ...byName, ...byPath }
  if (place.kind === 'booklet' && byName.kind !== 'booklet') {
    place = {
      kind: 'booklet',
      unit: byPath.unit ?? 3,
      week: byPath.week ?? '1',
      section: byPath.section ?? 'class',
      copy: nameCopy,
    }
  }
  // A "Blank" folder cannot make an annotated name blank; an "Annotated" one marks a plain name.
  if (place.kind === 'booklet' && pathCopy === 'annotated')
    place.copy = resolveCopy('annotated', place.copy) ?? place.copy
  if (!override) return place
  const { copy, ...rest } = override
  const out: ContourPlace = { ...place, ...rest }
  const resolved = resolveCopy(copy, nameCopy)
  if (resolved !== undefined) out.copy = resolved
  if (out.kind === 'booklet') {
    out.unit ??= 3
    out.week ??= '1'
    out.section ??= 'class'
    out.copy ??= nameCopy ?? 'blank'
  }
  return out
}

export function placeFiles<F extends BookletFile>(
  files: F[],
  overrides: Record<string, PlaceOverride> = {},
): ContourFile<F>[] {
  return files.map((file) => ({
    file,
    place: placeFile(file, overrides[file.id]),
    guess: classifyBooklet(file.name),
  }))
}

/** One booklet with its copies, opened like an exam paper with a tab per copy (D-090). */
export interface PlacedBooklet<F extends BookletFile = BookletFile> {
  key: string
  title: string
  unit: 3 | 4
  week: string
  section: ContourSection
  copies: Partial<Record<ContourCopy, F>>
}

const bookletLabel = (section: ContourSection): string =>
  section === 'workshop' ? 'Workshop' : 'Class booklet'

/**
 * Groups a week's copies into booklets: within one unit, week and section, files with the same
 * Contour number ("[1.2]") are one booklet. A file without one (added by hand under any name)
 * joins the booklet that still lacks that copy, or starts its own.
 */
export function groupBooklets<F extends BookletFile>(files: ContourFile<F>[]): PlacedBooklet<F>[] {
  type Group = {
    code: string | null
    first: ContourFile<F>
    copies: Partial<Record<ContourCopy, F>>
  }
  const slots = new Map<string, Group[]>()
  const loose: ContourFile<F>[] = []
  const out: PlacedBooklet<F>[] = []
  const slotOf = (p: ContourPlace) => `${p.unit}|${p.week}|${p.section}`
  const add = (groups: Group[], f: ContourFile<F>, code: string | null): void => {
    const copy = f.place.copy ?? 'blank'
    const open = groups.filter((x) => !x.copies[copy])
    const g =
      code !== null ? open.find((x) => x.code === code) : open.length === 1 ? open[0] : undefined
    if (g) g.copies[copy] = f.file
    else groups.push({ code, first: f, copies: { [copy]: f.file } })
  }
  for (const f of files) {
    const p = f.place
    if (p.kind !== 'booklet' || !p.unit || !p.week || !p.section) continue
    if (!f.guess) {
      loose.push(f)
      continue
    }
    const groups = slots.get(slotOf(p)) ?? []
    add(groups, f, f.guess.week)
    slots.set(slotOf(p), groups)
  }
  for (const f of loose) {
    const groups = slots.get(slotOf(f.place)) ?? []
    add(groups, f, null)
    slots.set(slotOf(f.place), groups)
  }
  for (const [slot, groups] of slots) {
    for (const g of groups) {
      const p = g.first.place
      const named = Object.values(g.copies)
        .map((file) => (file ? classifyBooklet(file.name) : null))
        .find(Boolean)
      const section = p.section ?? 'class'
      const what = named
        ? `[${named.week}] ${named.title}`
        : g.first.file.name.replace(/(\.pdf)+$/i, '').replace(/^copy of\s+/i, '')
      const anchor = g.copies.blank ?? g.first.file
      out.push({
        key: `${slot}|${anchor.id}`,
        title: `${what} · ${bookletLabel(section)}`,
        unit: p.unit ?? 3,
        week: p.week ?? '1',
        section,
        copies: g.copies,
      })
    }
  }
  return out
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

/** "Unit 3/Week 1 - Thermochemistry/Class notes": where a file sits, for search results. */
export function placeFolder(place: ContourPlace, title: string): string {
  if (place.kind === 'databook') return 'Data book'
  if (place.kind === 'notes' || !place.unit || !place.week) return 'Notes'
  const safe = title.replace(/[/:\\]/g, '-').trim()
  return [
    `Unit ${place.unit}`,
    `Week ${place.week}${safe ? ` - ${safe}` : ''}`,
    SECTION_LABEL[place.section ?? 'class'],
  ].join('/')
}
