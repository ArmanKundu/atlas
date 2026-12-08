import { MotionConfig } from 'framer-motion'
import { createHashRouter, Navigate, useLocation } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { ToastProvider } from '@/design/Toast'
import { TooltipProvider } from '@/design/Tooltip'
import { Onboarding } from '@/features/session/Onboarding'
import { ProfileGate } from '@/features/session/ProfileGate'
import { TimerProvider } from '@/features/timer/TimerProvider'
import { AppStateProvider, useAppState } from '@/lib/app-state'
import { CaptureRoute } from '@/routes/Capture'
import { DesignSystem } from '@/routes/DesignSystem'
import { Exam } from '@/routes/Exam'
import { Explain } from '@/routes/Explain'
import { Recorder } from '@/features/explainer/Recorder'
import { Thumb } from '@/features/explainer/Thumb'
import { ExamBuilder } from '@/routes/ExamBuilder'
import { PaperWorkspace } from '@/routes/PaperWorkspace'
import { MusicRoute } from '@/routes/Music'
import { Planner } from '@/routes/Planner'
import { Questions } from '@/routes/Questions'
import { PrintExam } from '@/routes/PrintExam'
import { PrintFeedback } from '@/routes/PrintFeedback'
import { PrintLogbook } from '@/routes/PrintLogbook'
import { Logbook } from '@/routes/Logbook'
import { MarkPaper } from '@/routes/MarkPaper'
import { Settings } from '@/routes/Settings'
import { Sit } from '@/routes/Sit'
import { School } from '@/routes/School'
import { Study } from '@/routes/Study'
import { SubjectRoute } from '@/routes/Subject'
import { TimerRoute } from '@/routes/Timer'
import { Today } from '@/routes/Today'
import { Shared } from '@/routes/Shared'
import { Tasks } from '@/routes/Tasks'
import {
  AssistantRoute,
  FlashcardsRoute,
  LibraryRoute,
  NotFound,
  ResultsRoute,
} from '@/routes/Tools'
import { Viewer } from '@/routes/Viewer'
import { AppShell } from './AppShell'
import { BuddyApp } from '@/features/buddy/BuddyApp'
import { CaptureApp } from '@/features/capture/CaptureApp'
import { GlowApp } from '@/features/music/GlowApp'
import { PillApp } from '@/features/capture/PillApp'
import { StickyApp } from '@/features/capture/StickyApp'

/** /assistant?ask=… is now the home chat, with the same question. */
function ToHome() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/', search }} replace />
}

// Hash routing: the packaged app is served from atlas://app/index.html, with no server to
// rewrite deep links.
const router = createHashRouter([
  // Print layouts render without the app frame; the main process turns them into PDFs.
  { path: '/print/exam/:examId', element: <PrintExam /> },
  { path: '/print/feedback/:id', element: <PrintFeedback /> },
  { path: '/print/logbook/:subject', element: <PrintLogbook /> },
  // Typing in (or scanning) the answers to a paper sat by hand, then the AI's feedback sheet.
  { path: '/mark/:paperId', element: <MarkPaper /> },
  // Sitting an exam takes the whole window: no sidebar, nothing to wander off to.
  { path: '/sit/:paperId', element: <Sit /> },
  // A paper takes the whole window too: three panes need the width.
  { path: '/paper/:paperId', element: <PaperWorkspace /> },
  // A hidden window draws a lesson frame by frame to make its video.
  { path: '/record/:lessonId', element: <Recorder /> },
  // A hidden window draws one moment of a lesson for its card's picture.
  { path: '/thumb', element: <Thumb /> },
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <AssistantRoute />, handle: { crumb: 'Chat' } },
      { path: 'today', element: <Today />, handle: { crumb: 'Today' } },
      { path: 'subjects/:subjectId', element: <SubjectRoute />, handle: { crumb: 'Subject' } },
      // Older links (a scan's "Check my work", Today's ask box) still arrive here.
      { path: 'assistant', element: <ToHome />, handle: { crumb: 'Chat' } },
      { path: 'explain', element: <Explain />, handle: { crumb: 'Explainer' } },
      { path: 'library', element: <LibraryRoute />, handle: { crumb: 'Library' } },
      { path: 'shared', element: <Shared />, handle: { crumb: 'Shared library' } },
      { path: 'tasks', element: <Tasks />, handle: { crumb: 'Tasks' } },
      { path: 'viewer/:sourceId', element: <Viewer />, handle: { crumb: 'Library' } },
      { path: 'exam', element: <Exam />, handle: { crumb: 'Exam' } },
      { path: 'questions', element: <Questions />, handle: { crumb: 'Questions' } },
      { path: 'logbook', element: <Logbook />, handle: { crumb: 'Error logbook' } },
      { path: 'logbook/:subject', element: <Logbook />, handle: { crumb: 'Error logbook' } },
      { path: 'flashcards', element: <FlashcardsRoute />, handle: { crumb: 'Flashcards' } },
      { path: 'planner', element: <Planner />, handle: { crumb: 'Calendar' } },
      {
        path: 'calendar',
        element: <Navigate to="/planner" replace />,
        handle: { crumb: 'Calendar' },
      },
      { path: 'study', element: <Study />, handle: { crumb: 'Study' } },
      { path: 'school', element: <School />, handle: { crumb: 'School' } },
      // Tools that were removed (Notes, Drills, the subject tools): old links land on Study.
      ...[
        'notes',
        'drills',
        'calculator',
        'periodic-table',
        'data-book',
        'formulas',
        'essay',
        'accounting',
      ].map((path) => ({ path, element: <Navigate to="/study" replace /> })),
      { path: 'results', element: <ResultsRoute />, handle: { crumb: 'Results' } },
      { path: 'timer', element: <TimerRoute />, handle: { crumb: 'Timer' } },
      { path: 'music', element: <MusicRoute />, handle: { crumb: 'Music' } },
      { path: 'capture', element: <CaptureRoute />, handle: { crumb: 'Capture' } },
      { path: 'exam-builder', element: <ExamBuilder />, handle: { crumb: 'Exam builder' } },
      { path: 'settings', element: <Settings />, handle: { crumb: 'Settings' } },
      { path: 'design', element: <DesignSystem />, handle: { crumb: 'Design system' } },
      { path: '*', element: <NotFound />, handle: { crumb: 'Not found' } },
    ],
  },
])

/** The screen helper's see-through window has its own tiny router (its links and Markdown need one). */
const buddyRouter = createHashRouter([{ path: '*', element: <BuddyApp /> }])
const isBuddy = window.location.hash.startsWith('#/buddy')
/** Quick capture, stickies and the timer pill are small floating windows (see main/capture-windows). */
const floatMatch = /^#\/(capture|sticky|pill|glow)(?:\/(.*))?$/.exec(window.location.hash)
const floatKind = floatMatch?.[1] ?? null
const floatArg = floatMatch?.[2] ? decodeURIComponent(floatMatch[2]) : ''

/** Chooses what to show: the profile picker, first-run setup, or the app itself. */
function Session() {
  const { meta } = useAppState()
  // The helper works whenever a profile is open in Atlas; it never shows the profile picker.
  if (isBuddy) return <RouterProvider router={buddyRouter} />
  if (floatKind) {
    // These windows only work with a profile open; they never show the profile picker.
    if (!meta?.onboardingDone) return null
    if (floatKind === 'glow') return <GlowApp config={floatArg} />
    if (floatKind === 'capture') return <CaptureApp />
    if (floatKind === 'sticky') return <StickyApp tag={floatArg || 'homework'} />
    return (
      <TimerProvider>
        <PillApp />
      </TimerProvider>
    )
  }
  if (!meta) return <ProfileGate />
  if (!meta.onboardingDone) return <Onboarding />
  return (
    <TimerProvider>
      <RouterProvider router={router} />
    </TimerProvider>
  )
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppStateProvider>
        <TooltipProvider delayDuration={350} skipDelayDuration={200}>
          <ToastProvider>
            <Session />
          </ToastProvider>
        </TooltipProvider>
      </AppStateProvider>
    </MotionConfig>
  )
}
