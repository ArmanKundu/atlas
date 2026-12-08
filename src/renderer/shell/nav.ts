import {
  BookOpen,
  BookMarked,
  CalendarDays,
  Clapperboard,
  FileText,
  GraduationCap,
  House,
  Layers,
  ListChecks,
  ListTodo,
  Library,
  School,
  MessageCircle,
  Music,
  Settings,
  ShieldCheck,
  StickyNote,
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
    to: '/logbook',
    label: 'Error logbook',
    icon: BookMarked,
    keywords: [
      'mistakes',
      'error log',
      'logbook',
      'binder',
      'print',
      'reattempt',
      'second brain',
      'contour',
    ],
  },
  {
    to: '/questions',
    label: 'Questions',
    icon: ListChecks,
    keywords: ['practice', 'past papers', 'mistakes', 'marking', 'question bank'],
  },
  {
    to: '/flashcards',
    label: 'Flashcards',
    icon: Layers,
    keywords: ['cards', 'review', 'spaced repetition'],
  },
  {
    to: '/results',
    label: 'Results',
    icon: TrendingUp,
    keywords: ['grades', 'marks', 'sac', 'scores', 'what if', 'study score', 'goal', 'tracker'],
  },
  {
    to: '/capture',
    label: 'Capture',
    icon: StickyNote,
    keywords: ['notes', 'sticky', 'stickies', 'homework', 'to do', 'todo', 'quick note'],
  },
  {
    to: '/tasks',
    label: 'Tasks',
    icon: ListTodo,
    keywords: ['board', 'help', 'transcribe', 'explain', 'question bank', 'friends', 'claude'],
  },
  {
    to: '/timer',
    label: 'Timer',
    icon: Timer,
    keywords: ['focus', 'pomodoro', 'stopwatch', 'stats'],
  },
  {
    to: '/music',
    label: 'Music',
    icon: Music,
    keywords: ['lyrics', 'spotify', 'apple music', 'song', 'screensaver', 'verci', 'lumn', 'glow'],
  },
]

/** Places reached from inside another page (Exam builder lives in Exam); still in the palette. */
export const NAV_NESTED: NavItem[] = [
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
  byPath('/music'),
]

/** The Study hub's groups, in order. */
export const STUDY_GROUPS: { title: string; blurb: string; items: NavItem[] }[] = [
  {
    title: 'Practise',
    blurb: 'Past papers, questions and exams made for you',
    items: ['/exam', '/questions', '/logbook', '/exam-builder'].map(byPath),
  },
  {
    title: 'Learn',
    blurb: 'Explainers and spaced review',
    items: ['/explain', '/flashcards'].map(byPath),
  },
  {
    title: 'Library and progress',
    blurb: 'Your files, shared resources, results and focus time',
    items: ['/library', '/shared', '/tasks', '/results', '/timer'].map(byPath),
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
