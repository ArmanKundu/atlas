import { Link } from 'react-router'
import { Page, PageHeader } from '@/design/Page'
import { EmptyState } from '@/design/States'
import { Locked } from '@/features/access/Locked'
import { useFeatures } from '@/features/access/useFeatures'
import { PeriodicTable } from '@/features/chemistry/PeriodicTable'
import { CalculatorView } from '@/features/calculator/CalculatorView'
import { DrillsView } from '@/features/drills/DrillsView'
import { FormulaSheet } from '@/features/maths/FormulaSheet'
import { DataBook } from '@/features/chemistry/DataBook'
import { EssayView } from '@/features/essay/EssayView'
import { AccountingView } from '@/features/accounting/AccountingView'
import { ChatView } from '@/features/chat/ChatView'
import { FlashcardsView } from '@/features/flashcards/FlashcardsView'
import { LibraryView } from '@/features/library/LibraryView'
import { NotesView } from '@/features/notes/NotesView'
import { ResultsView } from '@/features/results/ResultsView'

export function AssistantRoute() {
  const features = useFeatures()
  if (!features.loading && !features.assistant) return <Locked feature="assistant" />
  return <ChatView mode="home" />
}

export function LibraryRoute() {
  return (
    <Page>
      <PageHeader
        title="Library"
        description="Every resource you have imported, across all subjects. Open one to read and search it."
      />
      <LibraryView />
    </Page>
  )
}

export function NotesRoute() {
  return <NotesView />
}

export function FlashcardsRoute() {
  return (
    <Page>
      <PageHeader title="Flashcards" description="Spaced repetition across all your subjects." />
      <FlashcardsView />
    </Page>
  )
}

export function ResultsRoute() {
  return (
    <Page>
      <PageHeader
        title="Results"
        description="Your marks so far, weighted per subject. Slide a what-if score on anything still to come, or set a goal to see the average you need."
      />
      <ResultsView />
    </Page>
  )
}

export function PeriodicTableRoute() {
  return (
    <Page width="full" className="max-w-[1280px]">
      <PageHeader
        title="Periodic table"
        description="Every element, coloured by family or by a trend. Pick one for its electron configuration, shells and properties."
        actions={
          <Link
            to="/data-book"
            className="rounded-md px-2.5 py-1.5 text-ink-2 hover:bg-hover hover:text-ink"
          >
            Data book
          </Link>
        }
      />
      <PeriodicTable />
    </Page>
  )
}

export function CalculatorRoute() {
  return (
    <Page>
      <PageHeader
        title="Calculator"
        description="A scientific calculator with the data book constants, and a grapher for up to four functions."
      />
      <CalculatorView />
    </Page>
  )
}

export function DrillsRoute() {
  return (
    <Page>
      <PageHeader
        title="Drills"
        description="Short practice that sticks: learn what each command term asks for, and explain topics in plain words to find the gaps."
      />
      <DrillsView />
    </Page>
  )
}

export function AccountingRoute() {
  return (
    <Page width="full" className="max-w-[1280px]">
      <PageHeader
        title="Accounting workbook"
        description="Journal transactions and Atlas posts the ledger, the trial balance, the income statement and the balance sheet, so you can check your own working."
      />
      <AccountingView />
    </Page>
  )
}

export function EssayRoute() {
  return (
    <Page width="full" className="max-w-[1180px]">
      <PageHeader
        title="Essay workspace"
        description="Plan your contention and paragraphs, write against the clock, then check your piece and get feedback against the VCE criteria."
      />
      <EssayView />
    </Page>
  )
}

export function DataBookRoute() {
  return (
    <Page width="full" className="max-w-[1280px]">
      <PageHeader
        title="Chemistry data book"
        description="Constants, units, formulas, the electrochemical series with a cell builder, indicators and spectroscopy data."
      />
      <DataBook />
    </Page>
  )
}

export function FormulaSheetRoute() {
  return (
    <Page width="full" className="max-w-[1280px]">
      <PageHeader
        title="Formula sheet"
        description="The standard results for Mathematical Methods, Specialist Mathematics and General Mathematics, set out the way you will use them."
      />
      <FormulaSheet />
    </Page>
  )
}

export function NotFound() {
  return (
    <Page>
      <EmptyState eyebrow="Not found" title="That page does not exist">
        Use the sidebar or the search to get back on track.
      </EmptyState>
    </Page>
  )
}
