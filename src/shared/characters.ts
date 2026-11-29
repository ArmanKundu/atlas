/**
 * The Atlas team: a few characters, each a specialist like doctors in a clinic. Every helper
 * (agent prompt) belongs to one character; characters pass work to each other with a handoff.
 * Original characters in a flat bot style: one solid shape, two small slanted white eyes (D-060).
 */

export type CharacterId =
  'atlas' | 'tutor' | 'maths' | 'examiner' | 'planner' | 'writer' | 'memory' | 'science' | 'ledger'

export interface Character {
  id: CharacterId
  name: string
  /** What they do, in a few words, for the chat list. */
  role: string
  /** Body colour (both themes). */
  colour: string
  /** Body outline in a 100 × 100 box. */
  path: string
  /** Eye centres in the same box. Eyes are short white slanted strokes, glancing up-right. */
  eyes: readonly [{ x: number; y: number }, { x: number; y: number }]
  /** Stroke length of each eye. */
  eyeSize: number
  /** Helper (agent) ids this character answers as; the first is their default. */
  helpers: readonly string[]
}

export const CHARACTERS: readonly Character[] = [
  {
    id: 'atlas',
    name: 'Atlas',
    role: 'Your assistant. Routes you to the right specialist',
    colour: '#1f7bff',
    path: 'M30 14H66C80 14 90 24 90 38V80C90 87.5 84.5 93 77 93C71.5 93 67.5 90 65.5 85.5C59.5 90.5 51.5 93 43 93C25 93 11 80 11 62C11 51 16 42.5 23.5 37.5C16.5 35.5 12 30 12 24C12 18 19 14 30 14Z',
    eyes: [
      { x: 55, y: 44 },
      { x: 71, y: 41 },
    ],
    eyeSize: 13,
    helpers: [],
  },
  {
    id: 'tutor',
    name: 'Tutor',
    role: 'Explains anything until it clicks',
    colour: '#ffb020',
    path: 'M50 9C73 9 91 27 91 50C91 73 73 91 50 91C27 91 9 73 9 50C9 27 27 9 50 9Z',
    eyes: [
      { x: 54, y: 38 },
      { x: 70, y: 36 },
    ],
    eyeSize: 13,
    helpers: ['tutor', 'feynman', 'whiteboard'],
  },
  {
    id: 'maths',
    name: 'Maths',
    role: 'Solves, checks and coaches maths step by step',
    colour: '#7b5cff',
    path: 'M50 9C55 9 58 12 61 17L91 74C95 82 90 91 81 91H19C10 91 5 82 9 74L39 17C42 12 45 9 50 9Z',
    eyes: [
      { x: 50, y: 56 },
      { x: 64, y: 54 },
    ],
    eyeSize: 11,
    helpers: ['maths-coach', 'solver', 'proof-coach', 'checker'],
  },
  {
    id: 'examiner',
    name: 'Examiner',
    role: 'Sets exam questions, marks your answers like VCAA',
    colour: '#ff4d4f',
    path: 'M28 12H72C83 12 88 17 88 28V72C88 83 83 88 72 88H28C17 88 12 83 12 72V28C12 17 17 12 28 12Z',
    eyes: [
      { x: 52, y: 38 },
      { x: 68, y: 36 },
    ],
    eyeSize: 13,
    helpers: [
      'examiner',
      'marker',
      'exam-maker',
      'question-types',
      'command-terms',
      'exam-strategy',
    ],
  },
  {
    id: 'planner',
    name: 'Planner',
    role: 'Runs your calendar, reminders and study plans',
    colour: '#16b8a2',
    path: 'M50 6C68 6 80 19 80 37V63C80 81 68 94 50 94C32 94 20 81 20 63V37C20 19 32 6 50 6Z',
    eyes: [
      { x: 50, y: 32 },
      { x: 64, y: 30 },
    ],
    eyeSize: 11,
    helpers: ['planner', 'calendar', 'syllabus'],
  },
  {
    id: 'writer',
    name: 'Writer',
    role: 'Essays, text analysis, argument and notes',
    colour: '#ff4fa3',
    path: 'M30 26H70C86 26 96 37 96 50C96 63 86 74 70 74H30C14 74 4 63 4 50C4 37 14 26 30 26Z',
    eyes: [
      { x: 56, y: 42 },
      { x: 72, y: 40 },
    ],
    eyeSize: 12,
    helpers: ['essay-coach', 'text-analyst', 'argument-analyst', 'notes', 'language-partner'],
  },
  {
    id: 'memory',
    name: 'Memory',
    role: 'Flashcards, quizzes and memory tricks',
    colour: '#ff7a1a',
    path: 'M50 6C62 6 68 16 66 30C80 26 94 34 94 50C94 66 80 74 66 70C68 84 62 94 50 94C38 94 32 84 34 70C20 74 6 66 6 50C6 34 20 26 34 30C32 16 38 6 50 6Z',
    eyes: [
      { x: 52, y: 42 },
      { x: 66, y: 40 },
    ],
    eyeSize: 11,
    helpers: ['cards', 'quiz', 'mnemonics'],
  },
  {
    id: 'science',
    name: 'Lab',
    role: 'Chemistry and biology, experiments and data',
    colour: '#22c55e',
    path: 'M50 6C57 19 86 42 86 62C86 81 70 94 50 94C30 94 14 81 14 62C14 42 43 19 50 6Z',
    eyes: [
      { x: 52, y: 58 },
      { x: 67, y: 56 },
    ],
    eyeSize: 12,
    helpers: ['chem-partner', 'experiment-designer'],
  },
  {
    id: 'ledger',
    name: 'Ledger',
    role: 'Accounting: journals, ledgers and reports',
    colour: '#3d5afe',
    path: 'M42 10C47 7 53 7 58 10L83 24C88 27 91 32 91 38V62C91 68 88 73 83 76L58 90C53 93 47 93 42 90L17 76C12 73 9 68 9 62V38C9 32 12 27 17 24Z',
    eyes: [
      { x: 52, y: 40 },
      { x: 68, y: 38 },
    ],
    eyeSize: 12,
    helpers: ['accounting-tutor'],
  },
]

const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]))

export function character(id: string): Character {
  return BY_ID.get(id as CharacterId) ?? (CHARACTERS[0] as Character)
}

/** The character who answers as a helper; Atlas for anything unassigned. */
export function characterForHelper(helperId: string | null | undefined): Character {
  return (
    CHARACTERS.find((c) => helperId && c.helpers.includes(helperId)) ?? (CHARACTERS[0] as Character)
  )
}

/** One line per specialist, for the system prompt so characters can refer the student on. */
export function teamDirectory(): string {
  return CHARACTERS.filter((c) => c.id !== 'atlas')
    .map((c) => `- ${c.name} (${c.id}): ${c.role}`)
    .join('\n')
}

/** Who answers when chat is opened beside a page: the specialist for that page. */
const PAGE_HELPERS: [RegExp, string][] = [
  [/^\/(planner|calendar|school|today)/, 'planner'],
  [/^\/(exam|questions|paper|sit|drills|exam-builder)/, 'examiner'],
  [/^\/essay/, 'essay-coach'],
  [/^\/accounting/, 'accounting-tutor'],
  [/^\/(calculator|formulas)/, 'maths-coach'],
  [/^\/(periodic-table|data-book)/, 'chem-partner'],
  [/^\/flashcards/, 'cards'],
  [/^\/notes/, 'notes'],
  [/^\/explain/, 'tutor'],
]

export function helperForPath(path: string): string | null {
  return PAGE_HELPERS.find(([re]) => re.test(path))?.[1] ?? null
}
