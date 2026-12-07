import { z } from 'zod'

/**
 * The error logbook (D-086): every lost mark becomes one printed sheet, the question and a
 * reattempt on the front, the worked solution on the back, filed behind its Area of Study
 * divider in a binder per subject. The layout copies the Contour booklets; this file is the data
 * side: the entry shape, each subject's areas of study, the page plan, what has been printed, and
 * the compact format the AI fills in.
 *
 * Entries live in the profile on this computer (settings key `logbook.<subject>`); nothing is
 * sent anywhere unless the student shares a printed copy.
 */

export const LOGBOOK_STATUSES = ['learn', 'slip', 'mastered'] as const
export type LogbookStatus = (typeof LOGBOOK_STATUSES)[number]

export const LOGBOOK_MISTAKES = [
  'concept',
  'careless',
  'command_term',
  'working',
  'knowledge_gap',
  'unanswered',
] as const
export type LogbookMistake = (typeof LOGBOOK_MISTAKES)[number]

export const MISTAKE_LABEL: Record<LogbookMistake, string> = {
  concept: 'Concept',
  careless: 'Careless slip',
  command_term: 'Command term',
  working: 'Working shown',
  knowledge_gap: 'Knowledge gap',
  unanswered: 'Left blank',
}

const str = (n: number) => z.string().max(n)

export const LogbookPartSchema = z.object({
  l: str(4),
  q: str(2000),
  /** Shorter wording for the reattempt and solution headings. */
  short: str(400).default(''),
  m: z.number().min(0).max(30),
  /** Answer space on the reattempt: ruled lines or a grid (graphs, structures). */
  space: z.enum(['lines', 'grid']).default('lines'),
})

export const LogbookEntrySchema = z.object({
  id: str(40),
  subject: str(20),
  aos: str(10),
  kk: str(12).default(''),
  topic: str(120),
  source: str(120).default(''),
  qno: str(12).default('1'),
  of: z.number().min(0).max(60),
  got: z.number().min(0).max(60),
  chilli: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  status: z.enum(LOGBOOK_STATUSES).default('learn'),
  mistake: z.enum(LOGBOOK_MISTAKES).default('concept'),
  /** The "you knew this" note for a slip. */
  slip: str(400).default(''),
  /** The question as text (Markdown with $maths$ and \ce{}); printed when there is no photo. */
  stem: str(6000).default(''),
  /** Settings key of the question photo (a JPEG data URL), printed in place of the stem. */
  stemImg: str(80).nullable().default(null),
  /** Settings key of a photo or drawing of the working, kept for reference. */
  workImg: str(80).nullable().default(null),
  parts: z.array(LogbookPartSchema).max(12),
  wrote: z
    .array(z.object({ l: str(4), hw: str(600), pen: str(300), ok: z.boolean().default(false) }))
    .max(16)
    .default([]),
  sol: z
    .array(
      z.object({
        l: str(4),
        trig: str(600),
        steps: z.array(z.tuple([str(800), str(8)])).max(12),
      }),
    )
    .max(12)
    .default([]),
  mis: z.object({ q: str(300), truth: str(600) }).default({ q: '', truth: '' }),
  kt: z.array(str(300)).max(4).default([]),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type LogbookEntry = z.infer<typeof LogbookEntrySchema>
export type LogbookEntryInput = z.input<typeof LogbookEntrySchema>

/* ---------- subjects ---------- */

export interface LogbookArea {
  /** "1" for the maths subjects, "3.1" for the sciences (Unit 3 Area of Study 1). */
  n: string
  title: string
  short: string
  /** Picture name in an artwork folder; a drawn icon is used when it is missing. */
  icon: string
  kk: [string, string][]
}

export interface LogbookSubject {
  /** Matches `subjectKeyFor` in papers.ts. */
  key: string
  name: string
  coverTitle?: string
  code: string
  colour: string
  cover: string
  areas: LogbookArea[]
}

const MATHS_STATS: LogbookArea = {
  n: '4',
  title: 'Data Analysis, Probability & Statistics',
  short: 'Probability and statistics',
  icon: 'rm-mm-2.png',
  kk: [
    ['4.1', 'Discrete random variables'],
    ['4.2', 'Binomial distribution'],
    ['4.3', 'Continuous random variables'],
    ['4.4', 'Statistical inference'],
  ],
}

const INQUIRY = (n: string, icon: string): LogbookArea => ({
  n,
  title: 'Scientific Investigation',
  short: 'Scientific inquiry',
  icon,
  kk: [
    [`${n}.1`, 'Investigation design'],
    [`${n}.2`, 'Scientific evidence'],
    [`${n}.3`, 'Science communication'],
  ],
})

export const LOGBOOK_SUBJECTS: LogbookSubject[] = [
  {
    key: 'methods',
    name: 'Mathematical Methods',
    coverTitle: 'Mathematical<br>Methods',
    code: 'MM34',
    colour: '#e25e82',
    cover: 'mm-cover.png',
    areas: [
      {
        n: '1',
        title: 'Functions, Relations & Graphs',
        short: 'Functions, relations and graphs',
        icon: 'rm-mm-3.png',
        kk: [
          ['1.1', 'Graphs of polynomial functions'],
          ['1.2', 'Power, exponential, log & circular graphs'],
          ['1.3', 'Transformations of functions'],
          ['1.4', 'Sum, product & composite graphs'],
          ['1.5', 'Modelling with functions'],
        ],
      },
      {
        n: '2',
        title: 'Algebra, Number & Structure',
        short: 'Algebra, number and structure',
        icon: 'rm-mm-7.png',
        kk: [
          ['2.1', 'Solving polynomial equations'],
          ['2.2', 'Inverse functions'],
          ['2.3', 'Composite functions'],
          ['2.4', 'Literal equations & parameters'],
          ['2.5', 'Simultaneous linear equations'],
        ],
      },
      {
        n: '3',
        title: 'Calculus',
        short: 'Calculus',
        icon: 'rm-mm-8.png',
        kk: [
          ['3.1', 'Derivatives of standard functions'],
          ['3.2', 'Product, quotient & chain rules'],
          ['3.3', 'Graph sketching & optimisation'],
          ['3.4', 'Anti-derivatives'],
          ['3.5', 'Definite integrals & area'],
        ],
      },
      MATHS_STATS,
    ],
  },
  {
    key: 'specialist',
    name: 'Specialist Mathematics',
    coverTitle: 'Specialist<br>Mathematics',
    code: 'SM34',
    colour: '#b93d3f',
    cover: 'sm-cover.png',
    areas: [
      {
        n: '1',
        title: 'Discrete Mathematics',
        short: 'Discrete mathematics',
        icon: 'rm-sm-3.png',
        kk: [
          ['1.1', 'Logic and proof'],
          ['1.2', 'Proof by mathematical induction'],
          ['1.3', 'Proof by contradiction & counter-example'],
        ],
      },
      {
        n: '2',
        title: 'Functions, Relations & Graphs',
        short: 'Functions, relations and graphs',
        icon: 'rm-sm-4.png',
        kk: [
          ['2.1', 'Rational functions & partial fractions'],
          ['2.2', 'Graphs of rational functions'],
          ['2.3', 'Reciprocal & inverse circular functions'],
        ],
      },
      {
        n: '3',
        title: 'Algebra, Number & Structure',
        short: 'Algebra, number and structure',
        icon: 'rm-sm-2.png',
        kk: [
          ['3.1', 'Complex numbers in polar form'],
          ['3.2', 'Roots of complex numbers'],
          ['3.3', 'Regions & curves in the complex plane'],
        ],
      },
      {
        n: '4',
        title: 'Calculus',
        short: 'Calculus',
        icon: 'rm-mm-8.png',
        kk: [
          ['4.1', 'Techniques of integration'],
          ['4.2', 'Differential equations'],
          ['4.3', 'Kinematics'],
          ['4.4', 'Arc length & volumes'],
        ],
      },
      {
        n: '5',
        title: 'Space & Measurement',
        short: 'Space and measurement',
        icon: 'rm-mm-5.png',
        kk: [
          ['5.1', 'Vectors in three dimensions'],
          ['5.2', 'Vector & Cartesian equations'],
          ['5.3', 'Vector calculus'],
        ],
      },
      {
        n: '6',
        title: 'Data Analysis, Probability & Statistics',
        short: 'Probability and statistics',
        icon: 'rm-mm-2.png',
        kk: [
          ['6.1', 'Linear combinations of random variables'],
          ['6.2', 'Distribution of the sample mean'],
          ['6.3', 'Confidence intervals'],
          ['6.4', 'Hypothesis testing'],
        ],
      },
    ],
  },
  {
    key: 'general',
    name: 'General Mathematics',
    coverTitle: 'General<br>Mathematics',
    code: 'GM34',
    colour: '#6c4fc4',
    cover: 'gm-cover.png',
    areas: [
      {
        n: '1',
        title: 'Data Analysis, Probability & Statistics',
        short: 'Data analysis',
        icon: 'gm-1.png',
        kk: [
          ['1.1', 'Investigating data distributions'],
          ['1.2', 'Association between two variables'],
          ['1.3', 'Modelling linear associations'],
          ['1.4', 'Time series data'],
        ],
      },
      {
        n: '2',
        title: 'Discrete Mathematics',
        short: 'Discrete mathematics',
        icon: 'gm-2.png',
        kk: [
          ['2.1', 'Recursion & financial modelling'],
          ['2.2', 'Matrices & transition matrices'],
          ['2.3', 'Graphs & networks'],
          ['2.4', 'Exploring & travelling problems'],
        ],
      },
    ],
  },
  {
    key: 'chemistry',
    name: 'Chemistry',
    code: 'CH34',
    colour: '#df9841',
    cover: 'ch-cover.png',
    areas: [
      {
        n: '3.1',
        title: 'Sources of Energy',
        short: 'Supplying energy',
        icon: 'rm-ch-5.png',
        kk: [
          ['3.1.1', 'Carbon-based fuels'],
          ['3.1.2', 'Measuring changes in reactions (calorimetry)'],
          ['3.1.3', 'Galvanic cells & fuel cells'],
        ],
      },
      {
        n: '3.2',
        title: 'Rate & Yield of Reactions',
        short: 'Rate and yield',
        icon: 'rm-ch-9.png',
        kk: [
          ['3.2.1', 'Rates of chemical reactions'],
          ['3.2.2', 'Extent of reactions (equilibrium)'],
          ['3.2.3', 'Electrolysis'],
        ],
      },
      {
        n: '4.1',
        title: 'Organic Compounds',
        short: 'Organic compounds',
        icon: 'rm-ch-2.png',
        kk: [
          ['4.1.1', 'Structure, naming & properties'],
          ['4.1.2', 'Reactions & pathways'],
        ],
      },
      {
        n: '4.2',
        title: 'Analysis of Organic Compounds',
        short: 'Organic analysis',
        icon: 'rm-ch-4.png',
        kk: [
          ['4.2.1', 'Laboratory analysis'],
          ['4.2.2', 'Instrumental analysis'],
          ['4.2.3', 'Medicinal chemistry'],
        ],
      },
      INQUIRY('4.3', 'rm-ch-6.png'),
    ],
  },
  {
    key: 'biology',
    name: 'Biology',
    code: 'BI34',
    colour: '#45a271',
    cover: 'bi-cover.png',
    areas: [
      {
        n: '3.1',
        title: 'Nucleic Acids & Proteins',
        short: 'Nucleic acids and proteins',
        icon: 'rm-bi-5.png',
        kk: [
          ['3.1.1', 'Nucleic acids & proteins'],
          ['3.1.2', 'DNA manipulation techniques'],
        ],
      },
      {
        n: '3.2',
        title: 'Biochemical Pathways',
        short: 'Biochemical pathways',
        icon: 'rm-bi-4.png',
        kk: [
          ['3.2.1', 'Regulation of biochemical pathways'],
          ['3.2.2', 'Photosynthesis'],
          ['3.2.3', 'Cellular respiration'],
          ['3.2.4', 'Biotechnological applications'],
        ],
      },
      {
        n: '4.1',
        title: 'Responding to Pathogens',
        short: 'Responding to pathogens',
        icon: 'rm-bi-6.png',
        kk: [
          ['4.1.1', 'Responding to antigens'],
          ['4.1.2', 'Acquiring immunity'],
          ['4.1.3', 'Disease challenges & strategies'],
        ],
      },
      {
        n: '4.2',
        title: 'Species Over Time',
        short: 'Species over time',
        icon: 'bio-ob4.png',
        kk: [
          ['4.2.1', 'Genetic change in populations'],
          ['4.2.2', 'Changes in species'],
          ['4.2.3', 'Relatedness of species'],
          ['4.2.4', 'Human change over time'],
        ],
      },
      INQUIRY('4.3', 'rm-bi-9.png'),
    ],
  },
]

export function logbookSubject(key: string | null | undefined): LogbookSubject | null {
  return LOGBOOK_SUBJECTS.find((s) => s.key === key) ?? null
}

/** "CH 3.1.02": the subject's two-letter code, the area and the entry's place in it. */
export function entryCode(subject: LogbookSubject, number: string): string {
  return `${subject.code.slice(0, 2)} ${number}`
}

/* ---------- the book: which pages, in which order ---------- */

export type PageKind = 'cover' | 'contents' | 'divider' | 'log' | 'front' | 'back'

export interface PageSpec {
  /** Stays the same while the page means the same thing: "cover", "div:3.1", "front:<id>". */
  sig: string
  kind: PageKind
  /** Printed page number in the footer; the cover has none. */
  pg: number | null
  area: LogbookArea | null
  entry: LogbookEntry | null
  /** The entry's number in its area, "3.1.02". */
  number: string | null
  /** Changes when what the page shows changes, so a printed page can be flagged as out of date. */
  hash: string
}

/** Entries of one area in the order they were logged. */
export function areaEntries(entries: LogbookEntry[], area: string): LogbookEntry[] {
  return entries.filter((e) => e.aos === area).sort((a, b) => a.createdAt - b.createdAt)
}

/** "3.1" + 2 → "3.1.02"; "1" + 2 → "1.02". */
export function entryNumber(area: string, index: number): string {
  return `${area}.${String(index + 1).padStart(2, '0')}`
}

function hashOf(text: string): string {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

/**
 * The whole book, laid out for double-sided printing: cover, contents on its back, then for each
 * area a divider with its entry log behind it, then each entry as a front and a back.
 */
export function planBook(subject: LogbookSubject, entries: LogbookEntry[]): PageSpec[] {
  const pages: PageSpec[] = []
  let pg = 1
  const counts = subject.areas.map((a) => areaEntries(entries, a.n).length)
  pages.push({
    sig: 'cover',
    kind: 'cover',
    pg: null,
    area: null,
    entry: null,
    number: null,
    hash: 'c1',
  })
  pages.push({
    sig: 'contents',
    kind: 'contents',
    pg: pg++,
    area: null,
    entry: null,
    number: null,
    hash: hashOf(counts.join(',')),
  })
  for (const area of subject.areas) {
    const list = areaEntries(entries, area.n)
    pages.push({
      sig: `div:${area.n}`,
      kind: 'divider',
      pg: pg++,
      area,
      entry: null,
      number: null,
      hash: hashOf(area.kk.map(([k]) => list.filter((e) => e.kk === k).length).join(',')),
    })
    pages.push({
      sig: `log:${area.n}`,
      kind: 'log',
      pg: pg++,
      area,
      entry: null,
      number: null,
      hash: hashOf(list.map((e) => `${e.id}:${e.status}:${e.chilli}:${e.topic}`).join('|')),
    })
    list.forEach((entry, i) => {
      const number = entryNumber(area.n, i)
      const h = hashOf(`${number}:${entry.updatedAt}`)
      pages.push({
        sig: `front:${entry.id}`,
        kind: 'front',
        pg: pg++,
        area,
        entry,
        number,
        hash: h,
      })
      pages.push({ sig: `back:${entry.id}`, kind: 'back', pg: pg++, area, entry, number, hash: h })
    })
  }
  return pages
}

/** Page ranges for each area on the contents page. */
export function areaRanges(pages: PageSpec[]): Record<string, { from: number; to: number }> {
  const out: Record<string, { from: number; to: number }> = {}
  for (const p of pages) {
    if (!p.area || p.pg === null) continue
    const r = out[p.area.n]
    if (!r) out[p.area.n] = { from: p.pg, to: p.pg }
    else r.to = p.pg
  }
  return out
}

/* ---------- printing: page ranges and what is already in the binder ---------- */

/** Parses "1-4, 7, 9-10" into page numbers; out-of-range and junk parts are ignored. */
export function parseRanges(text: string, max: number): number[] {
  const out = new Set<number>()
  for (const part of text.split(/[,\s]+/)) {
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part.trim())
    if (!m) continue
    let a = Number(m[1])
    let b = m[2] ? Number(m[2]) : a
    if (a > b) [a, b] = [b, a]
    for (let n = Math.max(1, a); n <= Math.min(max, b); n++) out.add(n)
  }
  return [...out].sort((x, y) => x - y)
}

/** Writes page numbers back as compact ranges: [1,2,3,7] → "1-3, 7". */
export function formatRanges(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b)
  const parts: string[] = []
  let start: number | null = null
  let end = 0
  for (const n of sorted) {
    if (start !== null && n === end + 1) {
      end = n
      continue
    }
    if (start !== null) parts.push(start === end ? `${start}` : `${start}-${end}`)
    start = n
    end = n
  }
  if (start !== null) parts.push(start === end ? `${start}` : `${start}-${end}`)
  return parts.join(', ')
}

/** What has gone into the binder: page signature → the hash it had and when it was printed. */
export type PrintedLog = Record<string, { hash: string; at: number }>

export type PrintState = 'new' | 'changed' | 'printed'

export function printState(page: PageSpec, printed: PrintedLog): PrintState {
  const seen = printed[page.sig]
  if (!seen) return 'new'
  return seen.hash === page.hash ? 'printed' : 'changed'
}

/** Records pages as printed now. */
export function markPrinted(printed: PrintedLog, pages: PageSpec[], at: number): PrintedLog {
  const next = { ...printed }
  for (const p of pages) next[p.sig] = { hash: p.hash, at }
  return next
}

/* ---------- the AI's format: short to ask for, strict to read ---------- */

/** The areas and key knowledge as one compact list for the prompt ("3.1.2 Calorimetry; …"). */
export function areaList(subject: LogbookSubject): string {
  return subject.areas
    .map((a) => `AoS ${a.n} ${a.title}: ${a.kk.map(([k, t]) => `${k} ${t}`).join('; ')}`)
    .join('\n')
}

/** The user message for the logbook_entry task. Photos go alongside as files. */
export function entryPrompt(input: {
  subject: LogbookSubject
  question: string
  working: string
  marks: number | null
  guide: string
  source: string
  photos: { question: boolean; working: boolean }
}): string {
  const lines = [
    `Subject: VCE ${input.subject.name} Units 3/4.`,
    `Areas of study and key knowledge (use these codes):\n${areaList(input.subject)}`,
    input.source ? `Source: ${input.source}` : '',
    input.marks !== null ? `Total marks: ${input.marks}` : '',
    input.question.trim()
      ? `Question:\n${input.question.trim()}`
      : input.photos.question
        ? 'Question: in the first attached photo.'
        : '',
    input.working.trim()
      ? `What the student wrote:\n${input.working.trim()}`
      : input.photos.working
        ? 'What the student wrote: in the last attached photo (or drawn on the question photo).'
        : input.photos.question
          ? 'What the student wrote: on the question photo, if any working is visible; otherwise treat it as unanswered.'
          : 'What the student wrote: nothing given; treat it as unanswered.',
    input.guide.trim() ? `Marking guide / examiner report:\n${input.guide.trim()}` : '',
  ]
  return lines.filter(Boolean).join('\n\n')
}

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback

function firstJsonObject(text: string): unknown {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

const s = (v: unknown, n: number): string => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback

/**
 * Reads the AI's entry. Unknown areas fall back to the first one, marks are clamped, and missing
 * pieces become empty so the page still prints. Null when the reply is not an entry at all.
 */
export function readEntry(
  text: string,
  subject: LogbookSubject,
  base: { id: string; now: number; source: string; marks: number | null },
): LogbookEntry | null {
  const raw = firstJsonObject(text)
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const area = subject.areas.find((a) => a.n === String(r['aos'])) ?? subject.areas[0]
  if (!area) return null
  const aos = area.n
  const kk = area.kk.some(([k]) => k === String(r['kk']))
    ? String(r['kk'])
    : (area.kk[0]?.[0] ?? '')
  const partsRaw = Array.isArray(r['parts']) ? r['parts'] : []
  const parts = partsRaw.slice(0, 12).map((p, i) => {
    const o = (p ?? {}) as Record<string, unknown>
    return {
      l: s(o['l'], 4) || String.fromCharCode(97 + i),
      q: s(o['q'], 2000),
      short: s(o['short'], 400),
      m: Math.max(0, Math.min(30, num(o['m'], 1))),
      space: pick(o['space'], ['lines', 'grid'] as const, 'lines'),
    }
  })
  if (!parts.length) parts.push({ l: 'a', q: '', short: '', m: base.marks ?? 1, space: 'lines' })
  const total = parts.reduce((sum, p) => sum + p.m, 0)
  const of = Math.max(0, Math.min(60, base.marks ?? num(r['of'], total)))
  const got = Math.max(0, Math.min(of, num(r['got'], 0)))
  const wrote = (Array.isArray(r['wrote']) ? r['wrote'] : []).slice(0, 16).map((w) => {
    const o = (w ?? {}) as Record<string, unknown>
    return { l: s(o['l'], 4), hw: s(o['hw'], 600), pen: s(o['pen'], 300), ok: o['ok'] === true }
  })
  const sol = (Array.isArray(r['sol']) ? r['sol'] : []).slice(0, 12).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>
    const steps = (Array.isArray(o['steps']) ? o['steps'] : []).slice(0, 12).map((st) => {
      if (Array.isArray(st)) return [s(st[0], 800), s(st[1], 8)] as [string, string]
      return [s(st, 800), ''] as [string, string]
    })
    return { l: s(o['l'], 4), trig: s(o['trig'], 600), steps }
  })
  const mis = (r['mis'] ?? {}) as Record<string, unknown>
  const chilli = Math.round(num(r['chilli'], 2))
  const status = pick(r['status'], LOGBOOK_STATUSES, got >= of && of > 0 ? 'mastered' : 'learn')
  return LogbookEntrySchema.parse({
    id: base.id,
    subject: subject.key,
    aos,
    kk,
    topic: s(r['topic'], 120) || 'Untitled question',
    source: base.source || s(r['source'], 120),
    qno: s(r['qno'], 12) || '1',
    of,
    got,
    chilli: chilli <= 1 ? 1 : chilli >= 3 ? 3 : 2,
    status,
    mistake: pick(r['mistake'], LOGBOOK_MISTAKES, 'concept'),
    slip: status === 'slip' ? s(r['slip'], 400) : '',
    stem: s(r['stem'], 6000),
    stemImg: null,
    workImg: null,
    parts,
    wrote,
    sol,
    mis: { q: s(mis['q'], 300), truth: s(mis['truth'], 600) },
    kt: (Array.isArray(r['kt']) ? r['kt'] : [])
      .map((k) => s(k, 300))
      .filter(Boolean)
      .slice(0, 3),
    createdAt: base.now,
    updatedAt: base.now,
  })
}

/** Live marking while the student writes: a quick look, not the full entry. */
export interface LiveMark {
  score: number
  max: number
  good: string[]
  fix: string[]
  next: string
}

export function readLiveMark(text: string): LiveMark | null {
  const raw = firstJsonObject(text)
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const list = (v: unknown) =>
    (Array.isArray(v) ? v : [])
      .map((x) => s(x, 240))
      .filter(Boolean)
      .slice(0, 4)
  const max = Math.max(0, num(r['max'], 0))
  return {
    score: Math.max(0, Math.min(max || 60, num(r['score'], 0))),
    max,
    good: list(r['good']),
    fix: list(r['fix']),
    next: s(r['next'], 300),
  }
}

/* ---------- the second brain: patterns across every logbook ---------- */

export interface BrainNode {
  key: string
  label: string
  count: number
  open: number
  children: BrainNode[]
}

export interface BrainSummary {
  total: number
  open: number
  mastered: number
  slips: number
  marksLost: number
  byMistake: { type: LogbookMistake; count: number }[]
  /** Mistakes logged per week, oldest first, for the last `weeks` weeks. */
  weekly: number[]
  /** Key knowledge with two or more open entries: the repeat offenders. */
  hotspots: { subject: string; kk: string; title: string; count: number }[]
  tree: BrainNode[]
}

const WEEK = 7 * 24 * 3600 * 1000

/** Everything the brain page draws, worked out here so no AI call is needed to show it. */
export function brainSummary(entries: LogbookEntry[], now: number, weeks = 10): BrainSummary {
  const open = entries.filter((e) => e.status !== 'mastered')
  const byMistake = LOGBOOK_MISTAKES.map((type) => ({
    type,
    count: entries.filter((e) => e.mistake === type).length,
  }))
    .filter((m) => m.count)
    .sort((a, b) => b.count - a.count)
  const weekly = Array.from({ length: weeks }, (_, i) => {
    const end = now - (weeks - 1 - i) * WEEK
    return entries.filter((e) => e.createdAt > end - WEEK && e.createdAt <= end).length
  })
  const tree: BrainNode[] = []
  const hotspots: BrainSummary['hotspots'] = []
  for (const subject of LOGBOOK_SUBJECTS) {
    const mine = entries.filter((e) => e.subject === subject.key)
    if (!mine.length) continue
    const areas: BrainNode[] = []
    for (const area of subject.areas) {
      const inArea = mine.filter((e) => e.aos === area.n)
      if (!inArea.length) continue
      const kks: BrainNode[] = []
      for (const [k, title] of area.kk) {
        const inKk = inArea.filter((e) => e.kk === k)
        if (!inKk.length) continue
        const openHere = inKk.filter((e) => e.status !== 'mastered').length
        if (openHere >= 2) hotspots.push({ subject: subject.name, kk: k, title, count: openHere })
        kks.push({
          key: `${subject.key}:${k}`,
          label: title,
          count: inKk.length,
          open: openHere,
          children: [],
        })
      }
      areas.push({
        key: `${subject.key}:${area.n}`,
        label: area.title,
        count: inArea.length,
        open: inArea.filter((e) => e.status !== 'mastered').length,
        children: kks,
      })
    }
    tree.push({
      key: subject.key,
      label: subject.name,
      count: mine.length,
      open: mine.filter((e) => e.status !== 'mastered').length,
      children: areas,
    })
  }
  return {
    total: entries.length,
    open: open.length,
    mastered: entries.length - open.length,
    slips: entries.filter((e) => e.status === 'slip').length,
    marksLost: entries.reduce((sum, e) => sum + Math.max(0, e.of - e.got), 0),
    byMistake,
    weekly,
    hotspots: hotspots.sort((a, b) => b.count - a.count).slice(0, 8),
    tree,
  }
}

/** One line per entry, for the brain's AI insight (kept short: no stems, no solutions). */
export function brainDigest(entries: LogbookEntry[]): string {
  return entries
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-150)
    .map(
      (e) =>
        `${new Date(e.createdAt).toISOString().slice(0, 10)} | ${e.subject} ${e.kk || e.aos} | ${e.topic} | ${e.got}/${e.of} | ${e.mistake} | ${e.status}${e.mis.q ? ` | ${e.mis.q}` : ''}`,
    )
    .join('\n')
}

export const logbookKey = (subject: string): string => `logbook.${subject}`
export const printedKey = (subject: string): string => `logbook.printed.${subject}`
export const shareKey = (subject: string): string => `logbook.share.${subject}`
export const imageKey = (id: string, which: 'q' | 'w'): string => `logbook.img.${id}.${which}`
