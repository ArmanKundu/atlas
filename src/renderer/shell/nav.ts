import {
  Atom,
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

/** The main places, shown at full strength in the sidebar. */
export const NAV_PRIMARY: NavItem[] = [
  NAV_TODAY,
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
    label: 'Shared',
    icon: Users,
    keywords: ['community', 'friends', 'share', 'remix', 'public library', 'group', 'studocu'],
  },
  {
    to: '/planner',
    label: 'Planner',
    icon: CalendarDays,
    keywords: ['calendar', 'week', 'schedule', 'to-do', 'compass'],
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

/** Study tools, shown in a quieter second group. */
export const NAV_SECONDARY: NavItem[] = [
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

export const NAV_TOOLS: NavItem[] = [...NAV_PRIMARY, ...NAV_SECONDARY, ...NAV_NESTED]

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
