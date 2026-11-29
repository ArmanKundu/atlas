import {
  Atom,
  BookOpen,
  BookOpenCheck,
  Calculator,
  CalendarDays,
  Clapperboard,
  Dumbbell,
  FileText,
  FlaskConical,
  GraduationCap,
  House,
  Layers,
  ListChecks,
  Library,
  School,
  MessageCircle,
  NotebookPen,
  PenLine,
  Settings,
  Sigma,
  ShieldCheck,
  Timer,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** Extra words the command palette matches on. */
  keywords: string[]
}

/** Home is the chat: every tool can be asked for from here, and opens beside it. */
export const NAV_HOME: NavItem = {
  to: '/',
  label: 'Chat',
  icon: MessageCircle,
  keywords: ['home', 'assistant', 'ai', 'ask', 'tutor', 'bot', 'helper', 'new chat'],
}

export const NAV_TODAY: NavItem = {
  to: '/today',
  label: 'Today',
  icon: House,
  keywords: ['dashboard', 'study next', 'streak', 'stats'],
}

/** Places grouped into Study (the hub page); every one is also in the command palette. */
const NAV_PLACES: NavItem[] = [
  {
    to: '/exam',
    label: 'Exam',
    icon: GraduationCap,
    keywords: ['past papers', 'vcaa', 'examiner report', 'sit', 'practice', 'find a question'],
  },
  {
    to: '/explain',
    label: 'Explainer',
    icon: Clapperboard,
    keywords: ['whiteboard', 'video', 'lesson', 'visual', 'explain', 'animation', 'khan', 'tutor'],
  },
  {
    to: '/library',
    label: 'Library',
    icon: Library,
    keywords: ['resources', 'import', 'files', 'pdf', 'papers'],
  },
  {
    to: '/shared',
    label: 'Shared library',
    icon: Users,
    keywords: [
      'community',
      'friends',
      'share',
      'remix',
      'public library',
      'group',
      'studocu',
      'vcaa',
      'past exams',
      'examiner reports',
    ],
  },
  {
    to: '/planner',
    label: 'Calendar',
    icon: CalendarDays,
    keywords: ['planner', 'week', 'schedule', 'to-do', 'compass', 'reminders', 'timetable'],
  },
  {
    to: '/school',
    label: 'School',
    icon: School,
    keywords: [
      'compass',
      'learning tasks',
      'feedback',
      'grades',
      'sac',
      'results',
      'teacher comment',
    ],
  },
]

const NAV_TOOLSET: NavItem[] = [
  {
    to: '/questions',
    label: 'Questions',
    icon: ListChecks,
    keywords: ['practice', 'past papers', 'mistakes', 'marking', 'question bank'],
  },
  { to: '/notes', label: 'Notes', icon: NotebookPen, keywords: ['write', 'markdown', 'summary'] },
  {
    to: '/flashcards',
    label: 'Flashcards',
    icon: Layers,
    keywords: ['cards', 'review', 'spaced repetition'],
  },
  {
    to: '/drills',
    label: 'Drills',
    icon: Dumbbell,
    keywords: [
      'command terms',
      'feynman',
      'explain simply',
      'practice',
      'describe explain evaluate',
    ],
  },
  {
    to: '/calculator',
    label: 'Calculator',
    icon: Calculator,
    keywords: ['scientific', 'graphing', 'grapher', 'plot', 'maths', 'sin', 'log', 'constants'],
  },
  {
    to: '/periodic-table',
    label: 'Periodic table',
    icon: Atom,
    keywords: ['chemistry', 'elements', 'electron configuration', 'data book', 'atom', 'shells'],
  },
  {
    to: '/results',
    label: 'Results',
    icon: TrendingUp,
    keywords: ['grades', 'marks', 'sac', 'scores', 'what if', 'study score', 'goal', 'tracker'],
  },
  {
    to: '/timer',
    label: 'Timer',
    icon: Timer,
    keywords: ['focus', 'pomodoro', 'stopwatch', 'stats'],
  },
]

/** Places reached from inside another page (Exam builder lives in Exam); still in the palette. */
export const NAV_NESTED: NavItem[] = [
  {
    to: '/formulas',
    label: 'Formula sheet',
    icon: Sigma,
    keywords: [
      'maths',
      'methods',
      'general',
      'calculus',
      'probability',
      'derivative',
      'integral',
      'finance',
      'matrices',
    ],
  },
  {
    to: '/data-book',
    label: 'Chemistry data book',
    icon: FlaskConical,
    keywords: [
      'electrochemical series',
      'constants',
      'formulas',
      'indicators',
      'nmr',
      'infrared',
      'reduction potential',
      'cell',
    ],
  },
  {
    to: '/essay',
    label: 'Essay workspace',
    icon: PenLine,
    keywords: [
      'english',
      'essay',
      'text response',
      'argument analysis',
      'comparative',
      'writing',
      'contention',
    ],
  },
  {
    to: '/accounting',
    label: 'Accounting workbook',
    icon: BookOpenCheck,
    keywords: [
      'ledger',
      'journal',
      'trial balance',
      'balance sheet',
      'income statement',
      'debit credit',
    ],
  },
  {
    to: '/exam-builder',
    label: 'Exam builder',
    icon: FileText,
    keywords: ['practice exam', 'paper', 'generate'],
  },
]

const byPath = (to: string): NavItem => {
  const item = [...NAV_PLACES, ...NAV_TOOLSET, ...NAV_NESTED].find((i) => i.to === to)
  if (!item) throw new Error(`No nav item for ${to}`)
  return item
}

export const NAV_STUDY: NavItem = {
  to: '/study',
  label: 'Study',
  icon: BookOpen,
  keywords: ['tools', 'all tools', 'practice', 'revise', 'hub'],
}

/** The sidebar: six places. Everything else lives in Study (D-059, D-062, D-063). */
export const NAV_PRIMARY: NavItem[] = [
  NAV_TODAY,
  byPath('/planner'),
  byPath('/school'),
  NAV_STUDY,
  byPath('/exam'),
  byPath('/shared'),
]

/** The Study hub's groups, in order. */
export const STUDY_GROUPS: { title: string; blurb: string; items: NavItem[] }[] = [
  {
    title: 'Practise',
    blurb: 'Past papers, questions and exams made for you',
    items: ['/exam', '/questions', '/exam-builder', '/drills'].map(byPath),
  },
  {
    title: 'Learn',
    blurb: 'Explainers, notes and spaced review',
    items: ['/explain', '/notes', '/flashcards'].map(byPath),
  },
  {
    title: 'Subject tools',
    blurb: 'Calculators, data books and workspaces',
    items: [
      '/calculator',
      '/periodic-table',
      '/data-book',
      '/formulas',
      '/essay',
      '/accounting',
    ].map(byPath),
  },
  {
    title: 'Library and progress',
    blurb: 'Your files, shared resources, results and focus time',
    items: ['/library', '/shared', '/results', '/timer'].map(byPath),
  },
]

export const NAV_TOOLS: NavItem[] = [
  NAV_TODAY,
  NAV_STUDY,
  ...NAV_PLACES,
  ...NAV_TOOLSET,
  ...NAV_NESTED,
]

export const NAV_SETTINGS: NavItem = {
  to: '/settings',
  label: 'Settings',
  icon: Settings,
  keywords: ['preferences', 'theme', 'about', 'profile', 'backup'],
}

export const NAV_ALL: NavItem[] = [NAV_HOME, ...NAV_TOOLS, NAV_SETTINGS]

/** Only shown to the Atlas admin: who is in, what each person can use, and reports. */
export const NAV_ADMIN: NavItem = {
  to: '/shared?admin=1',
  label: 'Admin',
  icon: ShieldCheck,
  keywords: ['admin', 'users', 'access', 'features', 'reports', 'waitlist'],
}
