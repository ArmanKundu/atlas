import { unitCourse, unitLabel, type UnitFocus } from './units'
/**
 * The shape of each current VCE written examination, so a practice paper can be laid out the same
 * way: which books there are, reading and writing time, approved and supplied materials, the
 * sections with their question counts and marks, and the instructions printed for each section.
 * Measured from the 2025 papers (layout and standard instructions only, no questions).
 */
import { subjectKeyFor } from './papers'

export type SectionKind = 'mc' | 'written' | 'essay'

export interface FormatSection {
  /** "A", "B", "C"; empty for a paper with a single unnamed section. */
  letter: string
  /** Shown after the letter, e.g. "Multiple-choice questions". */
  name: string
  kind: SectionKind
  questions: number
  marks: number
  instructions: string[]
}

/**
 * - qa: one Question and Answer Book (answer space under each part).
 * - question: a Question Book or Task Book, then a separate Answer Book.
 * - mc: a Multiple-Choice Question Book, answers on the answer sheet.
 */
export type BookStyle = 'qa' | 'question' | 'mc'

export interface ExamFormat {
  id: string
  subjectKey: string
  subject: string
  /** "Examination 1", or empty when the subject sits one paper. */
  examLabel: string
  book: BookStyle
  /** The book's name on the cover. */
  bookName: string
  /** Name of the separate answer book, for the 'question' style. */
  answerBookName: string | null
  writingMinutes: number
  approved: string[]
  supplied: string[]
  /** Extra paragraphs on the cover, before the phones line (e.g. technology-free rules). */
  coverNotes: string[]
  /** Formula Sheet or Data Book referred to by the paper, if any. */
  reference: 'Formula Sheet' | 'Data Book' | null
  /** How many options a multiple-choice question has. */
  mcOptions: 4 | 5
  /** Answer space: ruled lines, maths working lines, or long essay pages. */
  answers: 'lines' | 'working' | 'essay'
  /** Areas of study a paper is grouped by (General Mathematics prints these as headings). */
  areas: string[]
  /** Printed after the last section instead of the usual end line. */
  criteria: string[]
  sections: FormatSection[]
  /** What the questions should feel like, for the AI writing new ones. */
  style: string
}

const MC_INSTRUCTIONS = (best: boolean, extra: string[] = []): string[] => [
  'Answer **all** questions in pencil on your Multiple-Choice Answer Sheet.',
  best
    ? 'Choose the response that is **correct** or that **best answers** the question.'
    : 'Choose the response that is **correct** for the question.',
  'A correct answer scores 1; an incorrect answer scores 0.',
  'Marks will **not** be deducted for incorrect answers.',
  'No marks will be given if more than one answer is completed for any question.',
  'Unless otherwise indicated, the diagrams in this book are **not** drawn to scale.',
  ...extra,
]

const WRITTEN_BASE = [
  'Answer **all** questions in the spaces provided.',
  'Write your responses in English.',
]
const NOT_TO_SCALE =
  'Unless otherwise indicated, the diagrams in this book are **not** drawn to scale.'
const GRAVITY = 'Take the acceleration due to gravity to have magnitude *g* m s⁻², where *g* = 9.8'
const CAS = 'One approved CAS calculator or CAS software, and one scientific calculator'
const TECH_FREE =
  'Students are **not** permitted to bring any technology (calculators or software), or notes of any kind, into the examination room.'

export const EXAM_FORMATS: ExamFormat[] = [
  {
    id: 'chemistry',
    subjectKey: 'chemistry',
    subject: 'Chemistry',
    examLabel: '',
    book: 'qa',
    bookName: 'Question and Answer Book',
    answerBookName: null,
    writingMinutes: 150,
    approved: ['One scientific calculator'],
    supplied: ['Question and Answer Book', 'Data Book', 'Multiple-Choice Answer Sheet'],
    coverNotes: [],
    reference: 'Data Book',
    mcOptions: 4,
    answers: 'lines',
    areas: [],
    criteria: [],
    sections: [
      {
        letter: 'A',
        name: 'Multiple-choice questions',
        kind: 'mc',
        questions: 30,
        marks: 30,
        instructions: MC_INSTRUCTIONS(true),
      },
      {
        letter: 'B',
        name: '',
        kind: 'written',
        questions: 7,
        marks: 90,
        instructions: [
          ...WRITTEN_BASE,
          'Give simplified answers to all numerical questions, with an appropriate number of significant figures; unsimplified answers will not be given full marks.',
          'Show all working in your answers to numerical questions; no marks will be given for an incorrect answer unless it is accompanied by details of the working.',
          'Ensure that chemical equations are balanced and that the formulas for individual substances include an indication of state, for example, H₂(g), NaCl(s).',
          NOT_TO_SCALE,
        ],
      },
    ],
    style:
      'Section B questions are long, 8 to 16 marks each, built around one experimental or industrial context with a diagram or data table, parts a., b., c. with sub-parts i., ii. Cite the Data Book by item number where useful ("Using item 13 of the Data Book"). Multiple-choice questions have four options A to D.',
  },
  {
    id: 'biology',
    subjectKey: 'biology',
    subject: 'Biology',
    examLabel: '',
    book: 'qa',
    bookName: 'Question and Answer Book',
    answerBookName: null,
    writingMinutes: 150,
    approved: [],
    supplied: ['Question and Answer Book', 'Multiple-Choice Answer Sheet'],
    coverNotes: [],
    reference: null,
    mcOptions: 4,
    answers: 'lines',
    areas: [],
    criteria: [],
    sections: [
      {
        letter: 'A',
        name: 'Multiple-choice questions',
        kind: 'mc',
        questions: 40,
        marks: 40,
        instructions: MC_INSTRUCTIONS(true),
      },
      {
        letter: 'B',
        name: '',
        kind: 'written',
        questions: 10,
        marks: 80,
        instructions: [...WRITTEN_BASE, NOT_TO_SCALE],
      },
    ],
    style:
      'Section B questions are 5 to 11 marks, each set in a scenario (a diagram, experiment or data table), with parts that move from identify and describe to explain, evaluate and design. At least one question is about a scientific investigation (variables, controls, validity). Multiple-choice questions have four options A to D.',
  },
  {
    id: 'methods-1',
    subjectKey: 'methods',
    subject: 'Mathematical Methods',
    examLabel: 'Examination 1',
    book: 'qa',
    bookName: 'Question and Answer Book',
    answerBookName: null,
    writingMinutes: 60,
    approved: [],
    supplied: ['Question and Answer Book', 'Formula Sheet'],
    coverNotes: [TECH_FREE],
    reference: 'Formula Sheet',
    mcOptions: 5,
    answers: 'working',
    areas: [],
    criteria: [],
    sections: [
      {
        letter: '',
        name: '',
        kind: 'written',
        questions: 9,
        marks: 40,
        instructions: [
          ...WRITTEN_BASE,
          'In all questions where a numerical answer is required, an exact value must be given unless otherwise specified.',
          'In questions where more than one mark is available, appropriate working must be shown.',
          NOT_TO_SCALE,
        ],
      },
    ],
    style:
      'Technology-free: every answer can be found by hand, with exact values. Short questions of 2 to 7 marks, parts a., b., c.',
  },
  {
    id: 'methods-2',
    subjectKey: 'methods',
    subject: 'Mathematical Methods',
    examLabel: 'Examination 2',
    book: 'qa',
    bookName: 'Question and Answer Book',
    answerBookName: null,
    writingMinutes: 120,
    approved: ['Protractors, set squares and aids for curve sketching', 'One bound reference', CAS],
    supplied: ['Question and Answer Book', 'Formula Sheet', 'Multiple-Choice Answer Sheet'],
    coverNotes: [],
    reference: 'Formula Sheet',
    mcOptions: 5,
    answers: 'working',
    areas: [],
    criteria: [],
    sections: [
      {
        letter: 'A',
        name: 'Multiple-choice questions',
        kind: 'mc',
        questions: 20,
        marks: 20,
        instructions: MC_INSTRUCTIONS(false),
      },
      {
        letter: 'B',
        name: '',
        kind: 'written',
        questions: 4,
        marks: 60,
        instructions: [
          ...WRITTEN_BASE,
          'In questions where a numerical answer is required, an exact value must be given unless otherwise specified.',
          'In questions where more than one mark is available, appropriate working must be shown.',
          NOT_TO_SCALE,
        ],
      },
    ],
    style:
      'CAS allowed. Section B has four long questions of 13 to 17 marks, each one extended context (a function modelling something, probability, calculus) with parts a. to h. growing harder. Multiple-choice questions have five options A to E.',
  },
  {
    id: 'specialist-1',
    subjectKey: 'specialist',
    subject: 'Specialist Mathematics',
    examLabel: 'Examination 1',
    book: 'qa',
    bookName: 'Question and Answer Book',
    answerBookName: null,
    writingMinutes: 60,
    approved: [],
    supplied: ['Question and Answer Book', 'Formula Sheet'],
    coverNotes: [TECH_FREE],
    reference: 'Formula Sheet',
    mcOptions: 5,
    answers: 'working',
    areas: [],
    criteria: [],
    sections: [
      {
        letter: '',
        name: '',
        kind: 'written',
        questions: 9,
        marks: 40,
        instructions: [
          ...WRITTEN_BASE,
          'Unless otherwise specified, an exact answer is required for each question.',
          'In questions where more than one mark is available, appropriate working must be shown.',
          NOT_TO_SCALE,
          GRAVITY,
        ],
      },
    ],
    style:
      'Technology-free: every answer can be found by hand, with exact values. Questions of 3 to 6 marks across calculus, vectors, complex numbers, proof, mechanics and statistics.',
  },
  {
    id: 'specialist-2',
    subjectKey: 'specialist',
    subject: 'Specialist Mathematics',
    examLabel: 'Examination 2',
    book: 'qa',
    bookName: 'Question and Answer Book',
    answerBookName: null,
    writingMinutes: 120,
    approved: ['Protractors, set squares and aids for curve sketching', 'One bound reference', CAS],
    supplied: ['Question and Answer Book', 'Formula Sheet', 'Multiple-Choice Answer Sheet'],
    coverNotes: [],
    reference: 'Formula Sheet',
    mcOptions: 5,
    answers: 'working',
    areas: [],
    criteria: [],
    sections: [
      {
        letter: 'A',
        name: 'Multiple-choice questions',
        kind: 'mc',
        questions: 20,
        marks: 20,
        instructions: MC_INSTRUCTIONS(false, [GRAVITY]),
      },
      {
        letter: 'B',
        name: '',
        kind: 'written',
        questions: 6,
        marks: 60,
        instructions: [
          ...WRITTEN_BASE,
          'Unless otherwise specified, an exact answer is required for each question.',
          'In questions where more than one mark is available, appropriate working must be shown.',
          NOT_TO_SCALE,
          GRAVITY,
        ],
      },
    ],
    style:
      'CAS allowed. Section B has six questions of 9 to 11 marks, one each on calculus, complex numbers, differential equations/kinematics, vectors, mechanics and statistical inference. Multiple-choice questions have five options A to E.',
  },
  {
    id: 'general-1',
    subjectKey: 'general',
    subject: 'General Mathematics',
    examLabel: 'Examination 1',
    book: 'mc',
    bookName: 'Multiple-Choice Question Book',
    answerBookName: null,
    writingMinutes: 90,
    approved: ['One bound reference that may be annotated', CAS],
    supplied: ['Multiple-Choice Question Book', 'Formula Sheet', 'Multiple-Choice Answer Sheet'],
    coverNotes: [],
    reference: 'Formula Sheet',
    mcOptions: 5,
    answers: 'lines',
    areas: [
      'Data analysis',
      'Recursion and financial modelling',
      'Matrices',
      'Networks and decision mathematics',
    ],
    criteria: [],
    sections: [
      {
        letter: '',
        name: '',
        kind: 'mc',
        questions: 40,
        marks: 40,
        instructions: MC_INSTRUCTIONS(false),
      },
    ],
    style:
      'Forty multiple-choice questions with five options A to E, grouped under area headings in this order: Data analysis (16), Recursion and financial modelling (8), Matrices (8), Networks and decision mathematics (8). Several questions may share one stimulus ("Use the following information to answer Questions 1 and 2.").',
  },
  {
    id: 'general-2',
    subjectKey: 'general',
    subject: 'General Mathematics',
    examLabel: 'Examination 2',
    book: 'qa',
    bookName: 'Question and Answer Book',
    answerBookName: null,
    writingMinutes: 90,
    approved: ['One bound reference that may be annotated', CAS],
    supplied: ['Question and Answer Book', 'Formula Sheet'],
    coverNotes: [],
    reference: 'Formula Sheet',
    mcOptions: 5,
    answers: 'lines',
    areas: [
      'Data analysis',
      'Recursion and financial modelling',
      'Matrices',
      'Networks and decision mathematics',
    ],
    criteria: [],
    sections: [
      {
        letter: '',
        name: '',
        kind: 'written',
        questions: 18,
        marks: 60,
        instructions: [
          ...WRITTEN_BASE,
          'In all questions where a numerical answer is required, you should only round your answer when instructed to do so.',
          NOT_TO_SCALE,
        ],
      },
    ],
    style:
      'Short questions of 2 to 6 marks, grouped under area headings in this order: Data analysis, Recursion and financial modelling, Matrices, Networks and decision mathematics. Data questions give a table or plot to work from.',
  },
  {
    id: 'accounting',
    subjectKey: 'accounting',
    subject: 'Accounting',
    examLabel: '',
    book: 'question',
    bookName: 'Question Book',
    answerBookName: 'Answer Book',
    writingMinutes: 120,
    approved: ['One scientific calculator'],
    supplied: ['Question Book', 'Answer Book'],
    coverNotes: [],
    reference: null,
    mcOptions: 4,
    answers: 'lines',
    areas: [],
    criteria: [],
    sections: [
      {
        letter: '',
        name: '',
        kind: 'written',
        questions: 8,
        marks: 100,
        instructions: [
          'Answer **all** questions in the Answer Book provided.',
          'Write your responses in English.',
        ],
      },
    ],
    style:
      'Eight questions of 10 to 16 marks, each about one small business, with source documents (invoices, credit notes, EFT records, ledgers) shown as tables. Parts ask to prepare journal entries, ledger accounts or reports, calculate, explain and discuss, mixing financial and ethical considerations.',
  },
  {
    id: 'english',
    subjectKey: 'english',
    subject: 'English',
    examLabel: '',
    book: 'question',
    bookName: 'Task Book',
    answerBookName: 'Answer Book',
    writingMinutes: 180,
    approved: ['An English and/or bilingual printed dictionary'],
    supplied: ['Task Book', 'Answer Book'],
    coverNotes: [],
    reference: null,
    mcOptions: 4,
    answers: 'essay',
    areas: [],
    criteria: [
      '**Section A** will be assessed against the following criteria:',
      '- knowledge and understanding of the text, its structure, and the ideas, concerns and values it explores',
      '- development of a coherent analysis in response to the topic',
      '- use of evidence from the text to support the analysis',
      '- use of fluent expression through appropriate use of vocabulary and conventions of Standard Australian English',
      '**Section B** will be assessed against the following criteria:',
      '- use of relevant idea(s) drawn from one Framework of Ideas, the title provided and at least one piece of stimulus material',
      '- development of a cohesive text with a clear purpose',
      '- use of fluent expression and language suited to the purpose, audience and context',
      '**Section C** will be assessed against the following criteria:',
      '- understanding of the argument(s) presented and point(s) of view expressed',
      '- analysis of ways in which argument and written, spoken and visual language are used to persuade an intended audience',
      '- control and effectiveness of language use, as appropriate to the task',
    ],
    sections: [
      {
        letter: 'A',
        name: 'Analytical response to a text',
        kind: 'essay',
        questions: 1,
        marks: 20,
        instructions: [
          'You must write an analytical response to a selected text on one of the topics (either i or ii) provided for that text.',
          'Your response should engage with the ideas, concerns and values raised by the topic and be supported by close reference to the text.',
          'In the Answer Book, indicate which text you have chosen to write on and whether you have chosen to answer i or ii.',
          'Section A is worth one-third of the total marks for the examination.',
        ],
      },
      {
        letter: 'B',
        name: 'Creating a text',
        kind: 'essay',
        questions: 1,
        marks: 20,
        instructions: [
          'In this section, you must create one written text (not including song, poetry or verse).',
          'In your text, you must include meaningful connections with ideas drawn from one of the Frameworks of Ideas, the title provided for it and at least one piece of its stimulus material.',
          'You must develop your text with a clear purpose, incorporating at least one of the following: to explain, to express, to reflect, to argue.',
          'Section B is worth one-third of the total marks for the examination.',
        ],
      },
      {
        letter: 'C',
        name: 'Analysis of argument and language',
        kind: 'essay',
        questions: 1,
        marks: 20,
        instructions: [
          'In this section, you are required to analyse the use of argument(s) and language to persuade an intended audience to share the point of view expressed in a persuasive text.',
          'Read the background information and the material that follows, and write an analytical response to the task.',
          'Section C is worth one-third of the total marks for the examination.',
        ],
      },
    ],
    style:
      'Section A: two topics (i and ii) for each of the texts the student names, each a quotation or proposition followed by a task word ("Discuss.", "To what extent…?"). Section B: one Framework of Ideas (Personal journeys, Connections, Reflections or Writing about country) with a title and three short pieces of original stimulus. Section C: a short background paragraph and an original persuasive piece of about 600 words (an opinion piece, speech or letter, optionally described visual) to analyse.',
  },
]

export function formatById(id: string | null | undefined): ExamFormat | null {
  return EXAM_FORMATS.find((f) => f.id === id) ?? null
}

/**
 * The format as a paper for the chosen units: a Units 1 and 2 paper keeps the Units 3 and 4 layout
 * (as Year 11 mock exams do) but is named "Mathematical Methods Units 1 & 2" on its cover.
 */
export function formatForUnits(
  f: ExamFormat | null,
  units: UnitFocus | undefined,
): ExamFormat | null {
  if (!f || !units || units === '34') return f
  return { ...f, subject: `${f.subject} ${unitLabel(units)}` }
}

/** The format a saved spec was made for, named for its units. */
export const formatForSpec = (spec: Partial<ExamSpec> | null | undefined): ExamFormat | null =>
  formatForUnits(formatById(spec?.formatId), spec?.units)

/** The formats a subject can sit, by its name; empty when VCAA has no written exam modelled. */
export function formatsForSubject(subjectName: string): ExamFormat[] {
  const key = subjectKeyFor(subjectName) ?? (/biolog/i.test(subjectName) ? 'biology' : null)
  if (!key) return []
  return EXAM_FORMATS.filter((f) => f.subjectKey === key)
}

export const formatTitle = (f: ExamFormat): string =>
  [f.subject, f.examLabel].filter(Boolean).join(' ')

export const formatMarks = (f: ExamFormat): number => f.sections.reduce((n, s) => n + s.marks, 0)

/** "Section A", or "" for a single unnamed section. */
export const sectionLabel = (s: FormatSection): string => (s.letter ? `Section ${s.letter}` : '')

export type Difficulty = 'easier' | 'exam' | 'harder'
export type SourceMix = 'past' | 'new' | 'mix'
/** How many figures (graphs, diagrams, tables) the new questions use. */
export type FigureMix = 'any' | 'more' | 'none'

/** Question styles the student can ask for more of. */
export const QUESTION_STYLES = [
  { id: 'context', label: 'Real-world contexts', prompt: 'set in real-world contexts' },
  {
    id: 'multistep',
    label: 'Multi-step',
    prompt: 'multi-step, with later parts building on earlier ones',
  },
  { id: 'data', label: 'Data and graphs', prompt: 'reading and analysing data, tables and graphs' },
  { id: 'calc', label: 'Calculations', prompt: 'calculations with full working' },
  {
    id: 'explain',
    label: 'Explain and justify',
    prompt: 'explaining, justifying and evaluating in words',
  },
  { id: 'proof', label: 'Show that', prompt: '"show that" and proof-style parts' },
  { id: 'sketch', label: 'Sketching', prompt: 'sketching graphs and drawing diagrams' },
  {
    id: 'unfamiliar',
    label: 'Unfamiliar twists',
    prompt: 'unfamiliar situations that need the usual method applied in a new way',
  },
] as const
export type QuestionStyle = (typeof QUESTION_STYLES)[number]['id']

/** Everything that decides what a generated paper contains: two equal specs make the same exam. */
export interface ExamSpec {
  formatId: string
  /** Topic titles (not ids, so the spec means the same in every profile). */
  topics: string[]
  /** Free text: concepts, skills or dot points to stress. */
  concepts: string
  difficulty: Difficulty
  sources: SourceMix
  /** Section sizes the student chose; defaults to the format's. */
  sections: { letter: string; questions: number; marks: number }[]
  writingMinutes: number
  /** Which units the paper covers; missing means Units 3 and 4 (papers made before this). */
  units?: UnitFocus
  /** Figures in new questions; missing means as the real paper has them. */
  figures?: FigureMix
  /** Question styles to give more weight; missing means a normal spread. */
  styles?: QuestionStyle[]
}

export function defaultSpec(f: ExamFormat): ExamSpec {
  return {
    formatId: f.id,
    topics: [],
    concepts: '',
    difficulty: 'exam',
    sources: 'mix',
    sections: f.sections.map((s) => ({ letter: s.letter, questions: s.questions, marks: s.marks })),
    writingMinutes: f.writingMinutes,
  }
}

/** Scales the format to a chosen total of marks, keeping each section's share (at least 1). */
export function scaleSections(f: ExamFormat, totalMarks: number): ExamSpec['sections'] {
  const full = formatMarks(f)
  const ratio = Math.max(0.05, Math.min(1, totalMarks / full))
  return f.sections.map((s) => {
    const marks = Math.max(1, Math.round(s.marks * ratio))
    const questions =
      s.kind === 'mc' ? marks : Math.max(1, Math.min(s.questions, Math.round(s.questions * ratio)))
    return { letter: s.letter, questions, marks }
  })
}

/** Writing time in proportion to the marks, rounded to 5 minutes. */
export function scaledMinutes(f: ExamFormat, totalMarks: number): number {
  const minutes = (f.writingMinutes * totalMarks) / formatMarks(f)
  return Math.max(10, Math.round(minutes / 5) * 5)
}

const norm = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim()

/** A stable string for the spec: same choices in any order give the same key. */
export function canonicalSpec(spec: ExamSpec): string {
  return JSON.stringify({
    f: spec.formatId,
    t: [...new Set(spec.topics.map(norm))].filter(Boolean).sort(),
    c: norm(spec.concepts),
    d: spec.difficulty,
    s: spec.sources,
    x: spec.sections.map((s) => `${s.letter}:${s.questions}:${s.marks}`),
    m: spec.writingMinutes,
    // Only papers outside Units 3 and 4 carry it, so older fingerprints stay the same.
    ...(spec.units && spec.units !== '34' ? { u: spec.units } : {}),
    ...(spec.figures && spec.figures !== 'any' ? { g: spec.figures } : {}),
    ...(spec.styles?.length ? { y: [...spec.styles].sort() } : {}),
  })
}

/** Short hash of the spec (FNV-1a, 2 × 32 bits) used as the shared library tag. */
export function specFingerprint(spec: ExamSpec): string {
  const text = canonicalSpec(spec)
  let a = 0x811c9dc5
  let b = 0x01000193 ^ text.length
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0
  }
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`
}

/** Tag on every generated exam in the Shared library, and the one carrying its fingerprint. */
export const EXAM_TAG = 'atlas-exam'
export const fingerprintTag = (fp: string): string => `examfp-${fp}`

/** What travels in a shared exam's body. */
export interface SharedExamBody {
  v: 1
  spec: ExamSpec
  title: string
  bodyMd: string
  solutionsMd: string
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function fromBase64(b64: string): string {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

const EMBED = /<!-- atlas-exam ([A-Za-z0-9+/=]+) -->\s*$/

/**
 * A shared exam is a readable note (the paper, then the solutions) with the exact exam embedded
 * at the end in a comment, so friends can read it in the library and Atlas can open it again.
 */
export function writeSharedExam(exam: SharedExamBody): string {
  return [
    exam.bodyMd.trim(),
    '---',
    '# Solutions',
    exam.solutionsMd.replace(/^#\s+.*$/m, '').trim(),
    `<!-- atlas-exam ${toBase64(JSON.stringify(exam))} -->`,
  ].join('\n\n')
}

export function readSharedExam(body: string): SharedExamBody | null {
  const match = EMBED.exec(body)
  if (!match?.[1]) return null
  try {
    const parsed = JSON.parse(fromBase64(match[1])) as Partial<SharedExamBody>
    if (parsed.v !== 1 || typeof parsed.bodyMd !== 'string' || !parsed.spec) return null
    return parsed as SharedExamBody
  } catch {
    return null
  }
}

/** Instructions for the AI, describing the paper to write in the format's own terms. */
export function specPrompt(f: ExamFormat, spec: ExamSpec, bankCount: number): string {
  const sections = f.sections.flatMap((s, i) => {
    const chosen = spec.sections[i] ?? s
    // A section with nothing to write is left out, so the model does not invent questions for it.
    if (chosen.questions <= 0) return []
    const label = sectionLabel(s) || 'The paper'
    const what =
      s.kind === 'mc'
        ? `${chosen.questions} multiple-choice questions, 1 mark each, ${f.mcOptions} options (A to ${f.mcOptions === 5 ? 'E' : 'D'})`
        : s.kind === 'essay'
          ? `${chosen.questions} task, ${chosen.marks} marks`
          : `${chosen.questions} questions, ${chosen.marks} marks in total`
    const heading = s.letter
      ? `## Section ${s.letter}${s.name ? ` - ${s.name}` : ''}`
      : '## Questions'
    return [`- ${label}: ${what}. Section heading: "${heading}".`]
  })
  return [
    `Paper: ${formatTitle(f)}, ${f.bookName}, writing time ${spec.writingMinutes} minutes.`,
    'Sections:',
    ...sections,
    f.areas.length
      ? `Group the questions under these area headings, each written as a line "#### <area>" before its first question: ${f.areas.join('; ')}.`
      : '',
    f.reference
      ? `Students have the ${f.reference}; refer to it where an official paper would.`
      : '',
    `Units: ${unitCourse(spec.units ?? '34')}.`,
    spec.topics.length ? `Topics: ${spec.topics.join('; ')}.` : '',
    spec.concepts.trim() ? `Stress these concepts and skills: ${spec.concepts.trim()}.` : '',
    `Difficulty: ${spec.difficulty === 'easier' ? 'a little easier than the real exam, for building confidence' : spec.difficulty === 'harder' ? 'harder than the real exam, like the hardest questions of past papers' : 'the same as the real exam: a spread from routine to discriminating'}.`,
    spec.figures === 'more'
      ? 'Figures: use more than the real paper does; most written questions and many multiple-choice questions should have a graph, diagram, spectrum, chart or table to work from. Make them rich, like a well-designed revision booklet: multi-part apparatus, cells and structures drawn carefully in SVG, several labelled features to read, and data the question genuinely depends on.'
      : spec.figures === 'none'
        ? 'Figures: write every question in words, tables and maths only: no graph, chart, network, energy or diagram blocks, and no parts that ask for a sketch.'
        : '',
    spec.styles?.length
      ? `Give more weight to questions that are ${spec.styles
          .map((id) => QUESTION_STYLES.find((q) => q.id === id)?.prompt)
          .filter(Boolean)
          .join('; ')}.`
      : '',
    bankCount > 0
      ? `${bankCount} questions from past papers are already placed; write only the questions asked for here.`
      : '',
    `Style: ${f.style}`,
  ]
    .filter(Boolean)
    .join('\n')
}
