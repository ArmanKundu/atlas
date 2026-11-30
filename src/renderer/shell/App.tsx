import { MotionConfig } from 'framer-motion'
import { createHashRouter, Navigate, useLocation } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { ToastProvider } from '@/design/Toast'
import { TooltipProvider } from '@/design/Tooltip'
import { Onboarding } from '@/features/session/Onboarding'
import { ProfileGate } from '@/features/session/ProfileGate'
import { TimerProvider } from '@/features/timer/TimerProvider'
import { AppStateProvider, useAppState } from '@/lib/app-state'
import { DesignSystem } from '@/routes/DesignSystem'
import { Exam } from '@/routes/Exam'
import { Explain } from '@/routes/Explain'
import { Recorder } from '@/features/explainer/Recorder'
import { Thumb } from '@/features/explainer/Thumb'
import { ExamBuilder } from '@/routes/ExamBuilder'
import { PaperWorkspace } from '@/routes/PaperWorkspace'
import { Planner } from '@/routes/Planner'
import { Questions } from '@/routes/Questions'
import { PrintExam } from '@/routes/PrintExam'
import { Settings } from '@/routes/Settings'
import { Sit } from '@/routes/Sit'
import { School } from '@/routes/School'
import { Study } from '@/routes/Study'
import { SubjectRoute } from '@/routes/Subject'
import { TimerRoute } from '@/routes/Timer'
import { Today } from '@/routes/Today'
import { Shared } from '@/routes/Shared'
import {
  AccountingRoute,
  EssayRoute,
  DataBookRoute,
  FormulaSheetRoute,
  AssistantRoute,
  CalculatorRoute,
  DrillsRoute,
  FlashcardsRoute,
  LibraryRoute,
  NotesRoute,
  NotFound,
  PeriodicTableRoute,
  ResultsRoute,
} from '@/routes/Tools'
import { Viewer } from '@/routes/Viewer'
import { AppShell } from './AppShell'
import { BuddyApp } from '@/features/buddy/BuddyApp'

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
      { path: 'viewer/:sourceId', element: <Viewer />, handle: { crumb: 'Library' } },
      { path: 'notes', element: <NotesRoute />, handle: { crumb: 'Notes' } },
      { path: 'exam', element: <Exam />, handle: { crumb: 'Exam' } },
      { path: 'questions', element: <Questions />, handle: { crumb: 'Questions' } },
      { path: 'flashcards', element: <FlashcardsRoute />, handle: { crumb: 'Flashcards' } },
      { path: 'planner', element: <Planner />, handle: { crumb: 'Calendar' } },
      {
        path: 'calendar',
        element: <Navigate to="/planner" replace />,
        handle: { crumb: 'Calendar' },
      },
      { path: 'study', element: <Study />, handle: { crumb: 'Study' } },
      { path: 'school', element: <School />, handle: { crumb: 'School' } },
      {
        path: 'periodic-table',
        element: <PeriodicTableRoute />,
        handle: { crumb: 'Periodic table' },
      },
      {
        path: 'accounting',
        element: <AccountingRoute />,
        handle: { crumb: 'Accounting workbook' },
      },
      { path: 'formulas', element: <FormulaSheetRoute />, handle: { crumb: 'Formula sheet' } },
      { path: 'data-book', element: <DataBookRoute />, handle: { crumb: 'Data book' } },
      { path: 'essay', element: <EssayRoute />, handle: { crumb: 'Essay workspace' } },
      { path: 'drills', element: <DrillsRoute />, handle: { crumb: 'Drills' } },
      { path: 'calculator', element: <CalculatorRoute />, handle: { crumb: 'Calculator' } },
      { path: 'results', element: <ResultsRoute />, handle: { crumb: 'Results' } },
      { path: 'timer', element: <TimerRoute />, handle: { crumb: 'Timer' } },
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

/** Chooses what to show: the profile picker, first-run setup, or the app itself. */
function Session() {
  const { meta } = useAppState()
  // The helper works whenever a profile is open in Atlas; it never shows the profile picker.
  if (isBuddy) return <RouterProvider router={buddyRouter} />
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
