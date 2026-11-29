/**
 * The Atlas team: a few characters, each a specialist like doctors in a clinic. Every helper
 * (agent prompt) belongs to one character; characters pass work to each other with a handoff.
 * Shapes and colours are original: flat shapes with two white oval eyes (D-059).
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
  /** Eye centres in the same box; eyes are white ovals. */
  eyes: readonly [{ x: number; y: number }, { x: number; y: number }]
  eyeSize: number
  /** Helper (agent) ids this character answers as; the first is their default. */
  helpers: readonly string[]
}

export const CHARACTERS: readonly Character[] = [
  {
    id: 'atlas',
    name: 'Atlas',
    role: 'Your assistant. Routes you to the right specialist',
    colour: '#2f7df6',
    // Soft squircle blob, a little wider at the bottom.
    path: 'M50 10C75 10 90 22 90 48C90 76 76 90 50 90C24 90 10 76 10 48C10 22 25 10 50 10Z',
    eyes: [
      { x: 38, y: 46 },
      { x: 62, y: 46 },
    ],
    eyeSize: 9,
    helpers: [],
  },
  {
    id: 'tutor',
    name: 'Tutor',
    role: 'Explains anything until it clicks',
    colour: '#f5a524',
    // Round sun with a flat base.
    path: 'M50 8C74 8 92 26 92 50C92 72 80 88 62 92H38C20 88 8 72 8 50C8 26 26 8 50 8Z',
    eyes: [
      { x: 39, y: 48 },
      { x: 61, y: 48 },
    ],
    eyeSize: 8.5,
    helpers: ['tutor', 'feynman', 'whiteboard'],
  },
  {
    id: 'maths',
    name: 'Maths',
    role: 'Solves, checks and coaches maths step by step',
    colour: '#7c5cf0',
    // Rounded triangle.
    path: 'M50 10C55 10 58 13 61 18L90 72C94 80 89 90 80 90H20C11 90 6 80 10 72L39 18C42 13 45 10 50 10Z',
    eyes: [
      { x: 41, y: 60 },
      { x: 59, y: 60 },
    ],
    eyeSize: 7.5,
    helpers: ['maths-coach', 'solver', 'proof-coach', 'checker'],
  },
  {
    id: 'examiner',
    name: 'Examiner',
    role: 'Sets exam questions, marks your answers like VCAA',
    colour: '#e5484d',
    // Rounded square.
    path: 'M30 12H70C82 12 88 18 88 30V70C88 82 82 88 70 88H30C18 88 12 82 12 70V30C12 18 18 12 30 12Z',
    eyes: [
      { x: 38, y: 47 },
      { x: 62, y: 47 },
    ],
    eyeSize: 8,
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
    colour: '#12a594',
    // Tall pill.
    path: 'M50 8C67 8 78 20 78 37V63C78 80 67 92 50 92C33 92 22 80 22 63V37C22 20 33 8 50 8Z',
    eyes: [
      { x: 41, y: 42 },
      { x: 59, y: 42 },
    ],
    eyeSize: 7.5,
    helpers: ['planner', 'calendar', 'syllabus'],
  },
  {
    id: 'writer',
    name: 'Writer',
    role: 'Essays, text analysis, argument and notes',
    colour: '#e54d9a',
    // Speech-bubble cloud.
    path: 'M28 18C34 10 45 9 52 14C59 8 71 9 77 17C87 19 92 29 89 39C94 47 91 59 82 63C80 74 70 80 60 77C53 84 41 85 34 78C24 80 15 73 14 63C7 58 6 46 12 40C8 30 16 19 28 18Z',
    eyes: [
      { x: 40, y: 46 },
      { x: 60, y: 46 },
    ],
    eyeSize: 8,
    helpers: ['essay-coach', 'text-analyst', 'argument-analyst', 'notes', 'language-partner'],
  },
  {
    id: 'memory',
    name: 'Memory',
    role: 'Flashcards, quizzes and memory tricks',
    colour: '#f76b15',
    // Four-petal flower.
    path: 'M50 6C62 6 68 16 66 30C80 26 94 34 94 50C94 66 80 74 66 70C68 84 62 94 50 94C38 94 32 84 34 70C20 74 6 66 6 50C6 34 20 26 34 30C32 16 38 6 50 6Z',
    eyes: [
      { x: 41, y: 50 },
      { x: 59, y: 50 },
    ],
    eyeSize: 7.5,
    helpers: ['cards', 'quiz', 'mnemonics'],
  },
  {
    id: 'science',
    name: 'Lab',
    role: 'Chemistry and biology, experiments and data',
    colour: '#30a46c',
    // Drop.
    path: 'M50 6C56 18 86 42 86 62C86 81 70 94 50 94C30 94 14 81 14 62C14 42 44 18 50 6Z',
    eyes: [
      { x: 40, y: 62 },
      { x: 60, y: 62 },
    ],
    eyeSize: 7.5,
    helpers: ['chem-partner', 'experiment-designer'],
  },
  {
    id: 'ledger',
    name: 'Ledger',
    role: 'Accounting: journals, ledgers and reports',
    colour: '#3e63dd',
    // Hexagon with soft corners.
    path: 'M42 10C47 7 53 7 58 10L83 24C88 27 91 32 91 38V62C91 68 88 73 83 76L58 90C53 93 47 93 42 90L17 76C12 73 9 68 9 62V38C9 32 12 27 17 24Z',
    eyes: [
      { x: 39, y: 48 },
      { x: 61, y: 48 },
    ],
    eyeSize: 8,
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
