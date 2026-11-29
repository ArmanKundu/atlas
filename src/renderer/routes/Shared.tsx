import { useDeferredValue, useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Popover } from 'radix-ui'
import {
  ArrowLeft,
  Bell,
  FolderSymlink,
  GraduationCap,
  LayoutGrid,
  List,
  LogOut,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  ThumbsUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import {
  MATERIALS,
  MATERIAL_LABELS,
  SHARED_STORAGE_QUOTA,
  canWrite,
  formatBytes,
  type CommunityStatus,
  type Material,
  type Profile,
  type SharedCard,
  type SharedKind,
  type Space,
} from '@shared/community'
import { UNITS } from '@shared/group-subjects'
import { Button, IconButton } from '@/design/Button'
import { Select, SubjectDot } from '@/design/Form'
import { Menu } from '@/design/Menu'
import { Segmented } from '@/design/Segmented'
import { EmptyState, ErrorState, SkeletonList } from '@/design/States'
import { useToast } from '@/design/Toast'
import { VcaaLibrary } from '@/features/exam/VcaaLibrary'
import { VcaaShelf } from '@/features/exam/VcaaShelf'
import { LinkedFolders } from '@/features/library/LinkedFolders'
import { AdminDialog } from '@/features/shared/AdminDialog'
import { EmailSignIn } from '@/features/shared/EmailSignIn'
import { InboxDialog } from '@/features/shared/InboxDialog'
import { KindIcon } from '@/features/shared/KindIcon'
import { AskAnswer, Digest } from '@/features/shared/LibraryAI'
import { KIND_LABEL, timeAgo } from '@/features/shared/kinds'
import { ShareDialog } from '@/features/shared/ShareDialog'
import { SharedPreview } from '@/features/shared/SharedPreview'
import { Avatar, SpaceTile } from '@/features/shared/SpaceBits'
import { useSharedStatus } from '@/features/shared/useSharedStatus'
import { changed, useAction, useLive } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { call, subscribe } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'
import { Mascot } from '@/mascot/Mascot'

type KindFilter = SharedKind | 'all'

/** Spaces of friends sharing notes, files and flashcards: browse, react, remix and share. */
export function Shared() {
  const status = useSharedStatus()
  if (status.error) {
    return (
      <div className="p-8">
        <ErrorState>{status.error}</ErrorState>
      </div>
    )
  }
  const s = status.data
  if (!s)
    return (
      <div className="p-8">
        <SkeletonList rows={4} />
      </div>
    )
  if (!s.configured) {
    return (
      <div className="mx-auto max-w-xl p-8 pt-16">
        <EmptyState eyebrow="Shared" title="Not connected yet" art={<Mascot size={64} />}>
          The shared library is not set up in this build.
        </EmptyState>
      </div>
    )
  }
  if (!s.signedIn || !s.profile) {
    return (
      <div className="flex h-full items-start justify-center overflow-y-auto p-8 pt-[12vh]">
        <div className="w-full max-w-[460px]">
          <div className="mb-6 flex flex-col items-center text-center">
            <Mascot size={64} />
            <h1 className="mt-4 text-[1.5rem] font-semibold tracking-[-0.02em] text-ink">
              {s.access === 'removed'
                ? 'Access removed'
                : s.access === 'waitlisted'
                  ? 'Atlas is full'
                  : s.signedIn
                    ? 'Almost there'
                    : 'Share with friends'}
            </h1>
            <p className="mt-1.5 max-w-[42ch] text-ink-2">
              {s.access === 'removed'
                ? 'Ask the Atlas admin if you think this is a mistake.'
                : s.access === 'waitlisted'
                  ? 'Places are kept small so Atlas stays among friends.'
                  : s.signedIn
                    ? 'Pick a name and @username so friends can invite you.'
                    : 'Join spaces with your friends to swap notes, files and flashcards. Sign in with your email; Atlas sends you a code.'}
            </p>
          </div>
          <div className="rounded-xl bg-surface p-5 shadow-pill ring-1 ring-line">
            <EmailSignIn status={s} />
          </div>
        </div>
      </div>
    )
  }
  return <Home status={s} profile={s.profile} />
}

function Home({ status, profile }: { status: CommunityStatus; profile: Profile }) {
  const toast = useToast()
  const spaces = useLive(['shared'], () => call('shared:spaces'))
  const [inbox, setInbox] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const signOut = useAction(async () => {
    await call('shared:signOut')
    changed('shared')
  })
  const [params, setParams] = useSearchParams()
  const item = params.get('item')
  // The sidebar's Admin link opens this with ?admin=1.
  const admin = adminOpen || params.get('admin') === '1'
  const setAdmin = (open: boolean): void => {
    setAdminOpen(open)
    if (!open && params.has('admin')) {
      const next = new URLSearchParams(params)
      next.delete('admin')
      setParams(next, { replace: true })
    }
  }
  const toolbar = (
    <>
      <IconButton label="Inbox" onClick={() => setInbox(true)}>
        <span className="relative">
          <Bell className="size-4" aria-hidden />
          {status.unread > 0 ? (
            <span className="absolute -top-1.5 -right-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-blue px-1 text-[0.625rem] font-semibold text-white">
              {status.unread}
            </span>
          ) : null}
        </span>
      </IconButton>
      <Menu
        trigger={
          <button
            type="button"
            aria-label="Your account"
            className="rounded-full p-0.5 hover:bg-hover"
          >
            <Avatar profile={profile} size={28} />
          </button>
        }
        items={[
          {
            label: `@${profile.username}`,
            icon: <Users className="size-4" aria-hidden />,
            onSelect: () => toast({ title: profile.displayName, description: status.email ?? '' }),
          },
          ...(status.isAdmin
            ? [
                {
                  label: 'Atlas admin',
                  icon: <ShieldCheck className="size-4" aria-hidden />,
                  onSelect: () => setAdmin(true),
                },
              ]
            : []),
          {
            label: 'Sign out',
            icon: <LogOut className="size-4" aria-hidden />,
            onSelect: () => void signOut.run(),
          },
        ]}
      />
    </>
  )
  return (
    <div className="flex h-full min-h-0">
      {spaces.error ? (
        <div className="p-8">
          <ErrorState>{spaces.error}</ErrorState>
        </div>
      ) : (
        <Browser
          key={item ?? ''}
          initialItem={item}
          status={status}
          spaces={spaces.data ?? []}
          toolbar={toolbar}
          onOpenInbox={() => setInbox(true)}
        />
      )}
      <InboxDialog
        open={inbox}
        onOpenChange={setInbox}
        onOpenSpace={() => setInbox(false)}
        onOpenAdmin={() => {
          setInbox(false)
          setAdmin(true)
        }}
      />
      {status.isAdmin ? <AdminDialog open={admin} onOpenChange={setAdmin} status={status} /> : null}
    </div>
  )
}

type Tab = 'home' | 'exams' | 'friends' | 'subjects' | 'drive' | 'mine'

const TABS: { value: Tab; label: string }[] = [
  { value: 'home', label: 'Home' },
  { value: 'exams', label: 'Exams' },
  { value: 'friends', label: 'Friends' },
  { value: 'subjects', label: 'Subjects' },
  { value: 'drive', label: 'Drive' },
  { value: 'mine', label: 'Mine' },
]

interface Filters {
  kind: KindFilter
  subject: string | null
  unit: number | null
  material: Material | null
  teacher: string | null
  sort: 'new' | 'top'
}

const NO_FILTERS: Filters = {
  kind: 'all',
  subject: null,
  unit: null,
  material: null,
  teacher: null,
  sort: 'new',
}

function filterCount(f: Filters): number {
  return [f.kind !== 'all', f.subject, f.unit, f.material, f.teacher, f.sort !== 'new'].filter(
    Boolean,
  ).length
}

/**
 * The library, organised: one search-or-ask bar, a few quick buttons, then tabs for VCAA exams,
 * what friends shared, each subject in depth, Google Drive folders and the student's own things.
 * Every filter lives behind one Filter button. The AI parts (Ask, What's new, the one-tap buttons
 * in the preview) all have a manual way to do the same thing.
 */
function Browser({
  status,
  spaces,
  toolbar,
  initialItem,
  onOpenInbox,
}: {
  status: CommunityStatus
  spaces: Space[]
  toolbar: ReactNode
  initialItem?: string | null
  onOpenInbox: () => void
}) {
  const [tab, setTab] = useSetting<Tab>('shared.tab', 'home')
  const [text, setText] = useState('')
  const query = useDeferredValue(text.trim())
  const [question, setQuestion] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [spaceId, setSpaceId] = useState<string | null>(null)
  const [subjectId, setSubjectId] = useState<string | null>(null)
  const [view, setView] = useSetting<'grid' | 'list'>('shared.view', 'grid')
  const [selected, setSelected] = useState<string | null>(initialItem ?? null)
  const [sharing, setSharing] = useState(false)
  // An AI summary written in the background: refresh the list and any open preview.
  useEffect(() => subscribe('shared:changed', () => changed('shared')), [])

  /** Everything shared, newest first: the Home tab, subject counts and the AI's reading list. */
  const everything = useLive(['shared'], () => call('shared:list', { sort: 'new' }))
  const list = useLive(
    ['shared'],
    () =>
      call('shared:list', {
        spaceId: tab === 'friends' ? spaceId : null,
        text: query,
        kind: filters.kind === 'all' ? null : filters.kind,
        subject: filters.subject,
        sort: filters.sort,
        mine: tab === 'mine',
        unit: filters.unit,
        material: filters.material,
        teacher: filters.teacher,
      }),
    [tab, spaceId, query, filters],
  )

  const all = everything.data?.items ?? []
  const used = everything.data?.storageUsed ?? 0
  const writable = spaces.some((s) => canWrite(s.role))
  const searching = query.length > 0
  const listTab = tab === 'friends' || tab === 'mine' || searching

  const ask = (q: string): void => {
    const trimmed = q.trim()
    if (trimmed) setQuestion(trimmed)
  }
  const pickTab = (next: Tab): void => {
    setTab(next)
    setSubjectId(null)
  }

  return (
    <div className="flex min-w-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-start gap-4 px-8 pt-7">
          <div className="min-w-0 flex-1">
            <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em] text-ink">
              Shared library
            </h1>
            <p className="mt-1 text-ink-2">VCAA exams, friends&rsquo; notes and Drive folders.</p>
          </div>
          <div className="flex items-center gap-1.5">
            {toolbar}
            {writable ? (
              <Button
                variant="primary"
                icon={<Share2 className="size-3.5" aria-hidden />}
                onClick={() => setSharing(true)}
              >
                Share
              </Button>
            ) : null}
          </div>
        </div>

        <div className="shrink-0 px-8 pt-5">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              ask(text)
            }}
            className="flex h-11 items-center gap-2.5 rounded-xl bg-sunken pr-1.5 pl-3.5 ring-1 ring-transparent ring-inset focus-within:bg-surface focus-within:ring-line-strong"
          >
            <Search className="size-4 shrink-0 text-ink-3" aria-hidden />
            <input
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                if (!e.target.value) setQuestion(null)
              }}
              placeholder="Search, or ask a question about anything shared"
              aria-label="Search or ask the library"
              className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3"
            />
            {text ? (
              <IconButton
                label="Clear"
                onClick={() => {
                  setText('')
                  setQuestion(null)
                }}
              >
                <X className="size-4" aria-hidden />
              </IconButton>
            ) : null}
            <Button
              type="submit"
              size="sm"
              disabled={!text.trim()}
              icon={<Sparkles className="size-3.5" aria-hidden />}
            >
              Ask AI
            </Button>
          </form>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <QuickChip
              icon={<Sparkles className="size-3.5" aria-hidden />}
              onClick={() => pickTab('home')}
            >
              What&rsquo;s new
            </QuickChip>
            <QuickChip
              icon={<GraduationCap className="size-3.5" aria-hidden />}
              onClick={() => pickTab('exams')}
            >
              Past exams
            </QuickChip>
            {writable ? (
              <QuickChip
                icon={<Share2 className="size-3.5" aria-hidden />}
                onClick={() => setSharing(true)}
              >
                Share something
              </QuickChip>
            ) : null}
            <QuickChip icon={<UserPlus className="size-3.5" aria-hidden />} onClick={onOpenInbox}>
              Join with a code
            </QuickChip>
            <QuickChip
              icon={<FolderSymlink className="size-3.5" aria-hidden />}
              onClick={() => pickTab('drive')}
            >
              Link a Drive folder
            </QuickChip>
          </div>

          <div className="mt-5 flex items-center gap-2 border-b border-line">
            <div role="tablist" aria-label="Library sections" className="flex min-w-0 gap-1">
              {TABS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.value && !searching}
                  onClick={() => {
                    pickTab(t.value)
                    setText('')
                    setQuestion(null)
                  }}
                  className={cn(
                    '-mb-px h-9 border-b-2 border-transparent px-2.5 text-ink-2 hover:text-ink',
                    tab === t.value && !searching && 'border-ink font-medium text-ink',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex-1" />
            {listTab ? (
              <div className="flex items-center gap-1.5 pb-1.5">
                <FilterButton
                  filters={filters}
                  onChange={setFilters}
                  subjects={everything.data?.subjects ?? []}
                  teachers={everything.data?.teachers ?? []}
                />
                <Segmented
                  label="View"
                  value={view}
                  onChange={setView}
                  options={[
                    {
                      value: 'grid',
                      label: 'Cards',
                      icon: <LayoutGrid className="size-3.5" aria-hidden />,
                    },
                    {
                      value: 'list',
                      label: 'List',
                      icon: <List className="size-3.5" aria-hidden />,
                    },
                  ]}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-8 py-5">
          {question ? (
            <div className="mb-5">
              <AskAnswer
                key={question}
                question={question}
                items={all}
                onOpen={setSelected}
                onClose={() => setQuestion(null)}
              />
            </div>
          ) : null}

          {searching ? (
            <ItemList
              title={`Matching “${query}”`}
              data={list.data?.items ?? null}
              error={list.error}
              view={view}
              selected={selected}
              onOpen={setSelected}
              empty="Nothing matches. Try other words, or press Ask AI."
            />
          ) : tab === 'home' ? (
            <div className="flex flex-col gap-8 pb-6">
              <Digest items={all} onOpen={setSelected} />
              <Shelf
                title="Newest"
                action={
                  all.length > 6 ? (
                    <button
                      type="button"
                      onClick={() => pickTab('friends')}
                      className="text-2xs font-medium text-ink-2 hover:text-ink"
                    >
                      See all
                    </button>
                  ) : null
                }
              >
                <ItemList
                  data={everything.data ? all.slice(0, 6) : null}
                  error={everything.error}
                  view="grid"
                  selected={selected}
                  onOpen={setSelected}
                  empty="Nothing shared yet. Share a note, file or flashcards and it shows up here."
                />
              </Shelf>
              <Shelf title="Your spaces">
                <SpaceList
                  spaces={spaces}
                  onOpen={(id) => {
                    setSpaceId(id)
                    pickTab('friends')
                  }}
                />
              </Shelf>
            </div>
          ) : tab === 'exams' ? (
            <VcaaShelf />
          ) : tab === 'friends' ? (
            <>
              {spaces.length > 1 ? (
                <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Space">
                  {[null, ...spaces].map((sp) => (
                    <button
                      key={sp?.id ?? 'all'}
                      type="button"
                      aria-pressed={spaceId === (sp?.id ?? null)}
                      onClick={() => setSpaceId(sp?.id ?? null)}
                      className={cn(
                        'h-7 rounded-full px-3 text-2xs ring-1 ring-line ring-inset hover:bg-hover',
                        spaceId === (sp?.id ?? null) &&
                          'bg-accent text-accent-fg ring-accent hover:bg-accent',
                      )}
                    >
                      {sp?.name ?? 'All spaces'}
                    </button>
                  ))}
                </div>
              ) : null}
              <ItemList
                data={list.data?.items ?? null}
                error={list.error}
                view={view}
                selected={selected}
                onOpen={setSelected}
                empty={
                  filterCount(filters)
                    ? 'Nothing matches these filters.'
                    : 'Nothing shared yet. Share a note, file or flashcards and it shows up here.'
                }
              />
            </>
          ) : tab === 'subjects' ? (
            subjectId ? (
              <SubjectDetail
                subjectId={subjectId}
                items={all}
                selected={selected}
                onOpen={setSelected}
                onBack={() => setSubjectId(null)}
                onAsk={(q) => {
                  setText(q)
                  ask(q)
                }}
              />
            ) : (
              <SubjectGrid items={all} onOpen={setSubjectId} />
            )
          ) : tab === 'drive' ? (
            <LinkedFolders />
          ) : (
            <ItemList
              data={list.data?.items ?? null}
              error={list.error}
              view={view}
              selected={selected}
              onOpen={setSelected}
              empty="You have not shared anything yet."
              action={
                writable ? (
                  <Button variant="primary" onClick={() => setSharing(true)}>
                    Share something
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>

        <div className="flex h-9 shrink-0 items-center gap-3 border-t border-line px-8 text-2xs text-ink-3">
          <span>{all.length} shared</span>
          <span aria-hidden>·</span>
          <span className="flex items-center gap-2">
            Files: {formatBytes(used)} of {formatBytes(SHARED_STORAGE_QUOTA)}
            <span className="h-1 w-24 overflow-hidden rounded-full bg-sunken">
              <span
                className={cn(
                  'block h-full rounded-full',
                  used / SHARED_STORAGE_QUOTA > 0.85 ? 'bg-warn' : 'bg-ink-3',
                )}
                style={{ width: `${Math.min(100, (used / SHARED_STORAGE_QUOTA) * 100)}%` }}
              />
            </span>
          </span>
        </div>
      </div>

      {selected ? (
        <SharedPreview
          id={selected}
          meId={status.userId}
          spaces={spaces}
          onClose={() => setSelected(null)}
        />
      ) : null}
      <ShareDialog
        open={sharing}
        onOpenChange={setSharing}
        spaces={spaces}
        defaultSpaceId={null}
        teachers={everything.data?.teachers ?? []}
      />
    </div>
  )
}

function QuickChip({
  icon,
  onClick,
  children,
}: {
  icon: ReactNode
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-2xs text-ink-2 ring-1 ring-line transition-[transform,background-color] duration-150 ease-out ring-inset hover:bg-hover hover:text-ink active:scale-[0.97]"
    >
      {icon}
      {children}
    </button>
  )
}

function Shelf({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section>
      <div className="mb-3 flex items-end justify-between gap-4">
        <h2 className="text-[1.0625rem] font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Every filter in one popover, with a count on the button and one "Clear" link. */
function FilterButton({
  filters,
  onChange,
  subjects,
  teachers,
}: {
  filters: Filters
  onChange: (f: Filters) => void
  subjects: string[]
  teachers: string[]
}) {
  const count = filterCount(filters)
  const set = (patch: Partial<Filters>): void => onChange({ ...filters, ...patch })
  const field = 'flex flex-col gap-1 text-2xs font-medium text-ink-2'
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button size="sm" icon={<SlidersHorizontal className="size-3.5" aria-hidden />}>
          Filter{count ? ` · ${count}` : ''}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="animate-fade z-50 flex w-72 flex-col gap-3 rounded-xl bg-surface p-4 shadow-dialog ring-1 ring-line"
        >
          <div className={field}>
            Type
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['all', 'All'],
                  ['note', 'Notes'],
                  ['file', 'Files'],
                  ['deck', 'Flashcards'],
                  ['lesson', 'Lessons'],
                  ['link', 'Links'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filters.kind === value}
                  onClick={() => set({ kind: value })}
                  className={cn(
                    'h-7 rounded-full px-2.5 font-normal text-ink-2 ring-1 ring-line ring-inset hover:bg-hover',
                    filters.kind === value &&
                      'bg-accent text-accent-fg ring-accent hover:bg-accent',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <label className={field}>
            Subject
            <Select
              value={filters.subject ?? ''}
              onChange={(e) => set({ subject: e.target.value || null })}
            >
              <option value="">Any subject</option>
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={field}>
              Unit
              <Select
                value={filters.unit ?? ''}
                onChange={(e) => set({ unit: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">Any</option>
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    Unit {u}
                  </option>
                ))}
              </Select>
            </label>
            <label className={field}>
              Sort
              <Select
                value={filters.sort}
                onChange={(e) => set({ sort: e.target.value as 'new' | 'top' })}
              >
                <option value="new">Newest</option>
                <option value="top">Most helpful</option>
              </Select>
            </label>
          </div>
          <label className={field}>
            Material
            <Select
              value={filters.material ?? ''}
              onChange={(e) => set({ material: (e.target.value || null) as Material | null })}
            >
              <option value="">Any material</option>
              {MATERIALS.map((m) => (
                <option key={m} value={m}>
                  {MATERIAL_LABELS[m]}
                </option>
              ))}
            </Select>
          </label>
          {teachers.length ? (
            <label className={field}>
              Teacher
              <Select
                value={filters.teacher ?? ''}
                onChange={(e) => set({ teacher: e.target.value || null })}
              >
                <option value="">Any teacher</option>
                {teachers.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}
          {count ? (
            <button
              type="button"
              onClick={() => onChange(NO_FILTERS)}
              className="self-start text-2xs font-medium text-ink-2 hover:text-ink"
            >
              Clear filters
            </button>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function ItemList({
  title,
  data,
  error,
  view,
  selected,
  onOpen,
  empty,
  action,
}: {
  title?: string
  data: SharedCard[] | null
  error: string | null
  view: 'grid' | 'list'
  selected: string | null
  onOpen: (id: string) => void
  empty: string
  action?: ReactNode
}) {
  if (error) return <ErrorState>{error}</ErrorState>
  if (!data) return <SkeletonList rows={4} />
  return (
    <div>
      {title ? <h2 className="mb-3 text-[1.0625rem] font-semibold text-ink">{title}</h2> : null}
      {data.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl p-4 text-ink-3 ring-1 ring-line ring-inset">
          {empty}
          {action}
        </div>
      ) : view === 'grid' ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
          {data.map((item) => (
            <GridCard
              key={item.id}
              item={item}
              showSpace
              active={selected === item.id}
              onOpen={() => onOpen(item.id)}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-line rounded-lg border border-line">
          {data.map((item) => (
            <ListRow
              key={item.id}
              item={item}
              showSpace
              active={selected === item.id}
              onOpen={() => onOpen(item.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function SpaceList({ spaces, onOpen }: { spaces: Space[]; onOpen: (id: string) => void }) {
  if (spaces.length === 0)
    return (
      <p className="rounded-xl p-4 text-ink-3 ring-1 ring-line ring-inset">
        You are not in any spaces yet. Ask a friend for a join code.
      </p>
    )
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5">
      {spaces.map((sp) => (
        <li key={sp.id}>
          <button
            type="button"
            onClick={() => onOpen(sp.id)}
            className="flex w-full items-center gap-3 rounded-[16px] p-3 text-left ring-1 ring-line transition-[transform,background-color] duration-150 ease-out ring-inset hover:bg-sunken active:scale-[0.985]"
          >
            <SpaceTile icon={sp.icon} color={sp.color} size={40} />
            <span className="min-w-0">
              <span className="block truncate font-medium text-ink">{sp.name}</span>
              <span className="block truncate text-2xs text-ink-3 tabular-nums">
                {sp.memberCount} {sp.memberCount === 1 ? 'member' : 'members'} · {sp.itemCount}{' '}
                shared
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** The student's subjects as cards, with how much friends have shared in each. */
function SubjectGrid({ items, onOpen }: { items: SharedCard[]; onOpen: (id: string) => void }) {
  const subjects = useSubjects()
  if (subjects.length === 0)
    return (
      <p className="rounded-xl p-4 text-ink-3 ring-1 ring-line ring-inset">
        Add your subjects in Settings → Subjects and each one gets its own page here.
      </p>
    )
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2.5">
      {subjects.map((s) => {
        const mine = items.filter((i) => i.subject === s.name)
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onOpen(s.id)}
              className="flex h-full w-full flex-col rounded-[16px] p-4 text-left ring-1 ring-line transition-[transform,background-color] duration-150 ease-out ring-inset hover:bg-sunken active:scale-[0.985]"
            >
              <span className="flex items-center gap-2 font-medium text-ink">
                <SubjectDot colour={s.colour} className="size-2.5" />
                <span className="truncate">{s.name}</span>
              </span>
              <span className="mt-1.5 text-2xs text-ink-3 tabular-nums">
                {mine.length ? `${mine.length} shared by friends` : 'Nothing shared yet'}
              </span>
              <span className="mt-auto pt-3 text-2xs font-medium text-ink-2">
                Exams, notes, flashcards and folders →
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

const KIND_ORDER: SharedKind[] = ['note', 'deck', 'lesson', 'file', 'link']

/** One subject in depth: quick AI asks, its VCAA papers, everything friends shared, its folders. */
function SubjectDetail({
  subjectId,
  items,
  selected,
  onOpen,
  onBack,
  onAsk,
}: {
  subjectId: string
  items: SharedCard[]
  selected: string | null
  onOpen: (id: string) => void
  onBack: () => void
  onAsk: (question: string) => void
}) {
  const subject = useSubjects().find((s) => s.id === subjectId)
  if (!subject) return null
  const shared = items.filter((i) => i.subject === subject.name)
  const prompts = [
    `What are the key ideas in ${subject.name} I should revise first?`,
    `What do the examiner reports say students get wrong in ${subject.name}?`,
    `What has been shared for ${subject.name} that I should look at?`,
  ]
  return (
    <div className="flex flex-col gap-8 pb-6">
      <div>
        <button
          type="button"
          onClick={onBack}
          className="mb-2 inline-flex items-center gap-1 text-2xs font-medium text-ink-2 hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          All subjects
        </button>
        <h2 className="flex items-center gap-2.5 text-[1.25rem] font-semibold tracking-[-0.01em] text-ink">
          <SubjectDot colour={subject.colour} className="size-3" />
          {subject.name}
        </h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {prompts.map((p) => (
            <QuickChip
              key={p}
              icon={<Sparkles className="size-3.5" aria-hidden />}
              onClick={() => onAsk(p)}
            >
              {p}
            </QuickChip>
          ))}
        </div>
      </div>

      <Shelf title="VCAA exams and reports">
        <div className="rounded-[16px] p-4 ring-1 ring-line ring-inset">
          <VcaaLibrary subject={subject} title={null} />
        </div>
      </Shelf>

      <Shelf title="From friends">
        {shared.length === 0 ? (
          <p className="rounded-xl p-4 text-ink-3 ring-1 ring-line ring-inset">
            Nothing shared for {subject.name} yet.
          </p>
        ) : (
          <div className="flex flex-col gap-5">
            {KIND_ORDER.map((kind) => {
              const group = shared.filter((i) => i.kind === kind)
              if (group.length === 0) return null
              return (
                <div key={kind}>
                  <h3 className="mb-2 text-2xs font-semibold tracking-wide text-ink-3 uppercase">
                    {KIND_PLURAL[kind]} · {group.length}
                  </h3>
                  <ItemList
                    data={group}
                    error={null}
                    view="grid"
                    selected={selected}
                    onOpen={onOpen}
                    empty=""
                  />
                </div>
              )
            })}
          </div>
        )}
      </Shelf>

      <Shelf title="Google Drive folders">
        <LinkedFolders subjectId={subject.id} />
      </Shelf>
    </div>
  )
}

const KIND_PLURAL: Record<SharedKind, string> = {
  note: 'Notes',
  deck: 'Flashcards',
  lesson: 'Lessons',
  file: 'Files',
  link: 'Links',
}

function Meta({ item }: { item: SharedCard }) {
  return (
    <span className="flex items-center gap-2 text-2xs text-ink-3">
      <span className="truncate">{item.author}</span>
      <span aria-hidden>·</span>
      <span className="shrink-0">{timeAgo(item.createdAt)}</span>
      <span className="flex-1" />
      <span
        className={cn('flex shrink-0 items-center gap-1', item.myReaction === 1 && 'text-success')}
      >
        <ThumbsUp
          className="size-3"
          fill={item.myReaction === 1 ? 'currentColor' : 'none'}
          aria-hidden
        />
        {item.ups}
      </span>
    </span>
  )
}

/** Units, material and teacher as small chips under the title. */
function Badges({ item }: { item: SharedCard }) {
  const chips = [
    item.units.length ? item.units.map((u) => `U${u}`).join(' ') : null,
    item.material !== 'other' && item.material !== 'notes' && item.material !== 'flashcards'
      ? MATERIAL_LABELS[item.material]
      : null,
    item.teacher || null,
    item.aiPending ? 'AI filling in…' : item.aiSummary ? 'AI summary' : null,
  ].filter((c): c is string => Boolean(c))
  if (chips.length === 0) return null
  return (
    <span className="mt-1.5 flex flex-wrap gap-1">
      {chips.map((c) => (
        <span key={c} className="rounded bg-sunken px-1.5 py-0.5 text-[0.6875rem] text-ink-2">
          {c}
        </span>
      ))}
    </span>
  )
}

function plainSummary(md: string): string {
  return md
    .replace(/^[-*]\s+/gm, '')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function detail(item: SharedCard): string {
  if (item.kind === 'file') return item.fileSize ? formatBytes(item.fileSize) : 'File'
  if (item.kind === 'link') return item.linkUrl ? new URL(item.linkUrl).hostname : 'Link'
  if (item.kind === 'note') return `${Math.max(1, Math.round(item.bodyLength / 1500))} min read`
  if (item.kind === 'lesson') return 'Explainer lesson'
  return KIND_LABEL[item.kind]
}

function GridCard({
  item,
  active,
  showSpace,
  onOpen,
}: {
  item: SharedCard
  active: boolean
  showSpace: boolean
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active || undefined}
      className={cn(
        'flex min-h-[176px] flex-col rounded-xl border border-line bg-surface p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm',
        active && 'border-blue-line ring-2 ring-blue-soft',
      )}
    >
      <div className="flex items-center gap-2.5">
        <KindIcon kind={item.kind} className="size-8" />
        <span className="min-w-0 truncate text-2xs text-ink-3">
          {showSpace ? `${item.spaceName} · ` : ''}
          {item.subject || KIND_LABEL[item.kind]} · {detail(item)}
        </span>
      </div>
      <p className="mt-3 line-clamp-2 font-semibold text-ink">{item.title}</p>
      <Badges item={item} />
      <p className="mt-1 mb-2 line-clamp-2 flex-1 text-2xs text-ink-2">
        {item.description || plainSummary(item.aiSummary)}
      </p>
      <Meta item={item} />
    </button>
  )
}

function ListRow({
  item,
  active,
  showSpace,
  onOpen,
}: {
  item: SharedCard
  active: boolean
  showSpace: boolean
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active || undefined}
      className={cn(
        'flex items-center gap-3 px-4 py-3 text-left hover:bg-hover',
        active && 'bg-blue-soft hover:bg-blue-soft',
      )}
    >
      <KindIcon kind={item.kind} className="size-8" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-ink">{item.title}</span>
        <span className="block truncate text-2xs text-ink-3">
          {showSpace ? `${item.spaceName} · ` : ''}
          {item.subject ? `${item.subject} · ` : ''}
          {KIND_LABEL[item.kind]} · {detail(item)}
        </span>
      </span>
      <span className="w-56 shrink-0">
        <Meta item={item} />
      </span>
    </button>
  )
}
