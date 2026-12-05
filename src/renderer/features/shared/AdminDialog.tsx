import { useMemo, useState } from 'react'
import {
  Activity,
  Bug,
  Check,
  ChevronDown,
  Copy,
  Hourglass,
  KeyRound,
  Lightbulb,
  MessageSquare,
  Minus,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  Undo2,
} from 'lucide-react'
import type { AccessEntry, CommunityStatus, Feedback } from '@shared/community'
import { FEATURES } from '@shared/features'
import { Button, IconButton } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Input } from '@/design/Form'
import { Menu } from '@/design/Menu'
import { Segmented } from '@/design/Segmented'
import { ErrorState, SkeletonList } from '@/design/States'
import { changed, useAction, useLive } from '@/lib/api'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'

type Tab = 'people' | 'reports' | 'settings'

const KIND_ICON = { bug: Bug, idea: Lightbulb, other: MessageSquare } as const
const KIND_LABEL = { bug: 'Bug', idea: 'Idea', other: 'Other' } as const
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** Only the Atlas admin sees this: who is in, who is waiting, passwords, features and reports. */
export function AdminDialog({
  open,
  onOpenChange,
  status,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  status: CommunityStatus
}) {
  const [tab, setTab] = useState<Tab>('people')
  const people = useLive(['shared', 'admin'], () => call('admin:access'))
  const reports = useLive(['admin'], () => call('admin:feedback'))
  const list = people.data ?? []
  const approved = list.filter((e) => e.status === 'approved').length
  const waiting = list.filter((e) => e.status === 'waitlisted').length
  const openReports = (reports.data ?? []).filter((f) => f.status !== 'done').length
  // eslint-disable-next-line react-hooks/purity -- a rough "this week" count, fine to read once per render
  const now = Date.now()
  const active = list.filter(
    (e) => e.lastSeen && now - new Date(e.lastSeen).getTime() < WEEK_MS,
  ).length
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Atlas admin"
      description="Let people in, reset passwords, choose features and read reports."
      width={720}
    >
      <div className="mb-4 grid grid-cols-4 gap-2">
        <Stat icon={Users} label="In Atlas" value={`${approved}/${status.capacity}`} />
        <Stat icon={Hourglass} label="Waiting" value={waiting} warn={waiting > 0} />
        <Stat icon={Bug} label="Open reports" value={openReports} warn={openReports > 0} />
        <Stat icon={Activity} label="Active this week" value={active} />
      </div>
      <Segmented
        label="Admin view"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'people', label: `People · ${list.length}` },
          { value: 'reports', label: `Reports${openReports ? ` · ${openReports}` : ''}` },
          { value: 'settings', label: 'Settings' },
        ]}
        className="mb-4 self-start"
      />
      {tab === 'people' ? (
        <People status={status} list={people.data} error={people.error} />
      ) : tab === 'reports' ? (
        <Reports />
      ) : (
        <Settings status={status} list={people.data} />
      )}
    </Dialog>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  warn,
}: {
  icon: typeof Users
  label: string
  value: string | number
  warn?: boolean
}) {
  return (
    <div className={cn('rounded-xl px-3 py-2.5', warn ? 'bg-warn-soft' : 'bg-sunken')}>
      <p className="flex items-center gap-1.5 text-2xs text-ink-3">
        <Icon className={cn('size-3.5', warn && 'text-warn')} aria-hidden />
        {label}
      </p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{value}</p>
    </div>
  )
}

/** "0.5.6" > "0.5.5": true when a is older than b. */
function older(a: string, b: string): boolean {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0)
  }
  return false
}

function People({
  status,
  list,
  error,
}: {
  status: CommunityStatus
  list: AccessEntry[] | undefined
  error: string | null
}) {
  const [q, setQ] = useState('')
  const setAccess = useAction(
    async (entry: AccessEntry, next: 'approved' | 'waitlisted' | 'removed') => {
      await call('admin:setAccess', { userId: entry.userId, status: next })
      changed('admin', 'shared-status')
    },
  )
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const all = list ?? []
    const hits = needle
      ? all.filter((e) =>
          [e.email, e.displayName ?? '', e.username ?? ''].some((v) =>
            v.toLowerCase().includes(needle),
          ),
        )
      : all
    return [...hits].sort(
      (a, b) =>
        new Date(b.lastSeen ?? b.createdAt).getTime() -
        new Date(a.lastSeen ?? a.createdAt).getTime(),
    )
  }, [list, q])

  if (error) return <ErrorState>{error}</ErrorState>
  if (!list) return <SkeletonList rows={4} />
  const latest = list.find((e) => e.userId === status.userId)?.appVersion ?? ''
  const approved = shown.filter((e) => e.status === 'approved')
  const waiting = shown.filter((e) => e.status === 'waitlisted')
  const removed = shown.filter((e) => e.status === 'removed')

  return (
    <div className="flex flex-col gap-5">
      <label className="flex h-9 items-center gap-2 rounded-md bg-surface px-2.5 ring-1 ring-line-strong ring-inset focus-within:ring-2 focus-within:ring-focus">
        <Search className="size-4 text-ink-3" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name, @username or email"
          className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-3"
        />
      </label>
      {setAccess.error ? <p className="text-2xs text-danger">{setAccess.error}</p> : null}

      <section>
        <h3 className="mb-2 text-2xs font-medium tracking-wide text-ink-3 uppercase">
          Waitlist · {waiting.length}
        </h3>
        {waiting.length === 0 ? (
          <p className="text-2xs text-ink-3">Nobody is waiting.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {waiting.map((e) => (
              <Person key={e.userId} entry={e} latest={latest}>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={setAccess.pending}
                  icon={<UserCheck className="size-3.5" aria-hidden />}
                  onClick={() => void setAccess.run(e, 'approved')}
                >
                  Let in
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={setAccess.pending}
                  onClick={() => void setAccess.run(e, 'removed')}
                >
                  Decline
                </Button>
              </Person>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-2xs font-medium tracking-wide text-ink-3 uppercase">
          In Atlas · {approved.length}
        </h3>
        <ul className="flex flex-col gap-1">
          {approved.map((e) => {
            const me = e.userId === status.userId
            return (
              <Person
                key={e.userId}
                entry={e}
                me={me}
                latest={latest}
                manage={!me}
                onWaitlist={() => void setAccess.run(e, 'waitlisted')}
                onRemove={() => void setAccess.run(e, 'removed')}
              />
            )
          })}
        </ul>
      </section>

      {removed.length > 0 ? (
        <section>
          <h3 className="mb-2 text-2xs font-medium tracking-wide text-ink-3 uppercase">
            Removed · {removed.length}
          </h3>
          <ul className="flex flex-col gap-1">
            {removed.map((e) => (
              <Person key={e.userId} entry={e} latest={latest} manage>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={setAccess.pending}
                  onClick={() => void setAccess.run(e, 'waitlisted')}
                >
                  Allow back
                </Button>
              </Person>
            ))}
          </ul>
          <p className="mt-1.5 text-2xs text-ink-3">
            Removed accounts cannot take a place by signing in again. Allow one back to put it on
            the waitlist, or delete it for good from its menu.
          </p>
        </section>
      ) : null}
    </div>
  )
}

/** When someone last opened Atlas, in words. */
function seen(at: string | null): string {
  if (!at) return 'not seen yet'
  const mins = Math.round((Date.now() - new Date(at).getTime()) / 60_000)
  if (mins < 10) return 'active now'
  if (mins < 60) return `seen ${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `seen ${hours} h ago`
  const days = Math.round(hours / 24)
  return days < 30 ? `seen ${days} d ago` : `seen ${new Date(at).toLocaleDateString()}`
}

/** Switches for what one person can use. Changes reach their app within a few minutes. */
function FeatureSwitches({ entry }: { entry: AccessEntry }) {
  const save = useAction(async (id: string, on: boolean) => {
    await call('admin:setFeatures', {
      userId: entry.userId,
      features: { ...entry.features, [id]: on },
    })
    changed('admin')
  })
  return (
    <div className="mt-2 mb-1 grid gap-1.5 rounded-lg bg-sunken p-3 sm:grid-cols-2">
      {FEATURES.map((f) => {
        const set = entry.features[f.id]
        const on = typeof set === 'boolean' ? set : f.default
        return (
          <button
            key={f.id}
            type="button"
            role="switch"
            aria-checked={on}
            disabled={save.pending}
            onClick={() => void save.run(f.id, !on)}
            className="flex items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-hover disabled:opacity-60"
          >
            <span
              className={cn(
                'relative h-5 w-9 shrink-0 rounded-full transition-colors',
                on ? 'bg-accent' : 'bg-line-strong',
              )}
            >
              <span
                className={cn(
                  'absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left]',
                  on ? 'left-[18px]' : 'left-0.5',
                )}
              />
            </span>
            <span className="min-w-0">
              <span className="block font-medium text-ink">{f.label}</span>
              <span className="block truncate text-2xs text-ink-3">{f.detail}</span>
            </span>
          </button>
        )
      })}
      {save.error ? <p className="text-2xs text-danger sm:col-span-2">{save.error}</p> : null}
    </div>
  )
}

type Panel = 'features' | 'password' | 'delete' | null

/** A password that is easy to read out or type: three short words and two digits. */
function makePassword(): string {
  const words = [
    'maple',
    'river',
    'orbit',
    'cedar',
    'pixel',
    'comet',
    'lemon',
    'tiger',
    'harbor',
    'violet',
    'atlas',
    'quartz',
    'sunny',
    'falcon',
    'meadow',
    'ember',
  ]
  const rand = (n: number): number => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % n
  const pick = (): string => words[rand(words.length)] ?? 'atlas'
  return `${pick()}-${pick()}-${pick()}-${rand(90) + 10}`
}

function Person({
  entry,
  me,
  latest,
  manage,
  onWaitlist,
  onRemove,
  children,
}: {
  entry: AccessEntry
  me?: boolean
  /** The newest app version anyone runs (the admin's), to flag people who should update. */
  latest: string
  /** Show the menu: features, reset password, delete account. */
  manage?: boolean
  onWaitlist?: () => void
  onRemove?: () => void
  children?: React.ReactNode
}) {
  const [panel, setPanel] = useState<Panel>(null)
  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p))
  const outdated = !!entry.appVersion && !!latest && older(entry.appVersion, latest)
  return (
    <li className="rounded-lg px-2 py-1.5 hover:bg-sunken/60">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">
            {entry.displayName ?? entry.email}
            {me ? (
              <span className="ml-1.5 text-2xs font-normal text-ink-3">(you, admin)</span>
            ) : null}
            {outdated ? (
              <span className="ml-1.5 rounded-full bg-warn-soft px-1.5 py-0.5 text-2xs font-normal text-warn">
                on v{entry.appVersion}
              </span>
            ) : null}
          </p>
          <p className="truncate text-2xs text-ink-3">
            {entry.username ? `@${entry.username} · ` : ''}
            {entry.email} · {seen(entry.lastSeen)}
            {entry.appVersion && !outdated ? ` · v${entry.appVersion}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {children}
          {manage && entry.status === 'approved' ? (
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={panel === 'features'}
              onClick={() => toggle('features')}
            >
              Features
              <ChevronDown
                className={cn(
                  'size-3.5 transition-transform',
                  panel === 'features' && 'rotate-180',
                )}
                aria-hidden
              />
            </Button>
          ) : null}
          {manage ? (
            <Menu
              trigger={
                <IconButton label={`More for ${entry.displayName ?? entry.email}`} size="sm">
                  <MoreHorizontal className="size-3.5" aria-hidden />
                </IconButton>
              }
              items={[
                {
                  label: 'Reset password',
                  icon: <KeyRound className="size-3.5" aria-hidden />,
                  onSelect: () => setPanel('password'),
                },
                {
                  label: 'Copy email',
                  icon: <Copy className="size-3.5" aria-hidden />,
                  onSelect: () => void navigator.clipboard.writeText(entry.email),
                },
                ...(entry.status === 'approved' && onWaitlist
                  ? [
                      {
                        label: 'Move to the waitlist',
                        icon: <Undo2 className="size-3.5" aria-hidden />,
                        onSelect: onWaitlist,
                      },
                    ]
                  : []),
                ...(entry.status === 'approved' && onRemove
                  ? [
                      {
                        label: 'Remove from Atlas',
                        icon: <UserMinus className="size-3.5" aria-hidden />,
                        onSelect: onRemove,
                      },
                    ]
                  : []),
                {
                  label: 'Delete account…',
                  icon: <Trash2 className="size-3.5" aria-hidden />,
                  onSelect: () => setPanel('delete'),
                },
              ]}
            />
          ) : null}
        </div>
      </div>
      {panel === 'features' ? <FeatureSwitches entry={entry} /> : null}
      {panel === 'password' ? <ResetPassword entry={entry} onClose={() => setPanel(null)} /> : null}
      {panel === 'delete' ? <DeleteAccount entry={entry} onClose={() => setPanel(null)} /> : null}
    </li>
  )
}

/** The admin sets a new password and passes it on (Atlas sends no emails). */
function ResetPassword({ entry, onClose }: { entry: AccessEntry; onClose: () => void }) {
  const [password, setPassword] = useState(makePassword)
  const [saved, setSaved] = useState(false)
  const save = useAction(async () => {
    await call('admin:setPassword', { userId: entry.userId, password })
    await navigator.clipboard.writeText(password).catch(() => undefined)
    setSaved(true)
  })
  if (saved)
    return (
      <div className="mt-2 mb-1 flex items-center gap-3 rounded-lg bg-success-soft p-3">
        <Check className="size-4 text-success" aria-hidden />
        <p className="flex-1 text-2xs text-ink-2">
          New password for <span className="font-medium text-ink">{entry.email}</span>:{' '}
          <span className="font-mono font-medium text-ink select-all">{password}</span> (copied).
          Send it to them; they can change it in Settings after signing in.
        </p>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Done
        </Button>
      </div>
    )
  return (
    <form
      className="mt-2 mb-1 flex flex-col gap-2 rounded-lg bg-sunken p-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (password.length >= 8) void save.run()
      }}
    >
      <p className="text-2xs text-ink-2">
        Set a new password for <span className="font-medium text-ink">{entry.email}</span>. Their
        old one stops working.
      </p>
      <div className="flex gap-2">
        <Input
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="font-mono"
          aria-label="New password"
        />
        <Button
          size="sm"
          variant="ghost"
          className="h-9"
          onClick={() => setPassword(makePassword())}
        >
          New one
        </Button>
        <Button
          type="submit"
          size="sm"
          variant="primary"
          className="h-9"
          disabled={password.length < 8 || save.pending}
        >
          {save.pending ? 'Saving…' : 'Set and copy'}
        </Button>
        <Button size="sm" variant="ghost" className="h-9" onClick={onClose}>
          Cancel
        </Button>
      </div>
      {save.error ? <p className="text-2xs text-danger">{save.error}</p> : null}
    </form>
  )
}

function DeleteAccount({ entry, onClose }: { entry: AccessEntry; onClose: () => void }) {
  const remove = useAction(async () => {
    await call('admin:deleteAccount', { userId: entry.userId })
    changed('admin', 'shared-status', 'shared')
  })
  return (
    <div className="mt-2 mb-1 flex items-center gap-3 rounded-lg bg-danger-soft p-3">
      <p className="flex-1 text-2xs text-ink-2">
        Delete <span className="font-medium text-ink">{entry.email}</span> for good? Their profile,
        spaces they own and everything they shared go too. This cannot be undone.
      </p>
      <Button size="sm" variant="ghost" onClick={onClose}>
        Cancel
      </Button>
      <Button
        size="sm"
        variant="danger"
        disabled={remove.pending}
        icon={<Trash2 className="size-3.5" aria-hidden />}
        onClick={() => void remove.run()}
      >
        {remove.pending ? 'Deleting…' : 'Delete'}
      </Button>
      {remove.error ? <p className="text-2xs text-danger">{remove.error}</p> : null}
    </div>
  )
}

/** Places, and switching a feature on or off for everyone at once. */
function Settings({ status, list }: { status: CommunityStatus; list: AccessEntry[] | undefined }) {
  const [cap, setCap] = useState<number | null>(null)
  const capacity = cap ?? status.capacity
  const saveCap = useAction(async (value: number) => {
    await call('admin:setCapacity', { capacity: value })
    setCap(null)
    changed('admin', 'shared-status')
  })
  const others = (list ?? []).filter((e) => e.status === 'approved' && e.userId !== status.userId)
  const setAll = useAction(async (id: string, on: boolean) => {
    for (const e of others)
      await call('admin:setFeatures', { userId: e.userId, features: { ...e.features, [id]: on } })
    changed('admin')
  })
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4 rounded-xl bg-sunken px-4 py-3">
        <div className="flex-1">
          <p className="font-medium text-ink">Places</p>
          <p className="text-2xs text-ink-2">
            {status.used} of {status.capacity} taken. New sign-ups wait once it is full.
          </p>
        </div>
        <div className="flex items-center gap-1">
          <IconButton
            label="One fewer place"
            size="sm"
            disabled={capacity <= 1}
            onClick={() => setCap(capacity - 1)}
          >
            <Minus className="size-3.5" aria-hidden />
          </IconButton>
          <span className="w-8 text-center font-semibold tabular-nums text-ink">{capacity}</span>
          <IconButton label="One more place" size="sm" onClick={() => setCap(capacity + 1)}>
            <Plus className="size-3.5" aria-hidden />
          </IconButton>
          {cap !== null && cap !== status.capacity ? (
            <Button
              size="sm"
              variant="primary"
              disabled={saveCap.pending}
              onClick={() => void saveCap.run(cap)}
            >
              Save
            </Button>
          ) : null}
        </div>
      </div>
      {saveCap.error ? <p className="text-2xs text-danger">{saveCap.error}</p> : null}

      <section>
        <h3 className="mb-1 flex items-center gap-1.5 text-2xs font-medium tracking-wide text-ink-3 uppercase">
          <SlidersHorizontal className="size-3.5" aria-hidden />
          Features for everyone
        </h3>
        <p className="mb-3 text-2xs text-ink-3">
          Sets the feature for all {others.length} people in Atlas at once. You can still change one
          person from their Features button.
        </p>
        <ul className="flex flex-col gap-1">
          {FEATURES.map((f) => {
            const on = others.filter((e) => {
              const set = e.features[f.id]
              return typeof set === 'boolean' ? set : f.default
            }).length
            return (
              <li
                key={f.id}
                className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-sunken/60"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{f.label}</p>
                  <p className="truncate text-2xs text-ink-3">
                    {f.detail} · on for {on} of {others.length}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={setAll.pending || others.length === 0 || on === others.length}
                  onClick={() => void setAll.run(f.id, true)}
                >
                  All on
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={setAll.pending || others.length === 0 || on === 0}
                  onClick={() => void setAll.run(f.id, false)}
                >
                  All off
                </Button>
              </li>
            )
          })}
        </ul>
        {setAll.error ? <p className="mt-2 text-2xs text-danger">{setAll.error}</p> : null}
      </section>
    </div>
  )
}

function Reports() {
  const list = useLive(['admin'], () => call('admin:feedback'))
  const [filter, setFilter] = useState<'open' | 'done'>('open')
  const mark = useAction(async (item: Feedback, next: Feedback['status']) => {
    await call('admin:setFeedback', { id: item.id, status: next })
    changed('admin')
  })
  if (list.error) return <ErrorState>{list.error}</ErrorState>
  if (!list.data) return <SkeletonList rows={3} />
  const shown = list.data.filter((f) =>
    filter === 'done' ? f.status === 'done' : f.status !== 'done',
  )
  return (
    <div className="flex flex-col gap-3">
      <Segmented
        label="Report filter"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'open', label: `Open · ${list.data.filter((f) => f.status !== 'done').length}` },
          { value: 'done', label: 'Done' },
        ]}
        className="self-start"
      />
      {shown.length === 0 ? (
        <p className="py-6 text-center text-2xs text-ink-3">Nothing here.</p>
      ) : null}
      {shown.map((f) => {
        const Icon = KIND_ICON[f.kind]
        return (
          <article
            key={f.id}
            className={cn(
              'rounded-xl p-4 ring-1 ring-line',
              f.status === 'new' && 'bg-blue-soft/40',
            )}
          >
            <div className="flex items-start gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
                <Icon className="size-3.5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">{f.title}</p>
                <p className="text-2xs text-ink-3">
                  {KIND_LABEL[f.kind]} · {f.from} · {new Date(f.createdAt).toLocaleString()} · v
                  {f.appVersion} · {f.platform}
                </p>
                {f.body ? (
                  <p className="mt-2 text-sm whitespace-pre-wrap text-ink-2">{f.body}</p>
                ) : null}
                {f.attachmentName ? <Attachment id={f.id} name={f.attachmentName} /> : null}
              </div>
              {f.status === 'done' ? (
                <Button size="sm" variant="ghost" onClick={() => void mark.run(f, 'seen')}>
                  Reopen
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Check className="size-3.5" aria-hidden />}
                  onClick={() => void mark.run(f, 'done')}
                >
                  Done
                </Button>
              )}
            </div>
          </article>
        )
      })}
    </div>
  )
}

/** Loads a report's screenshot or recording only when the admin asks to see it. */
function Attachment({ id, name }: { id: string; name: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const video = /\.(webm|mp4)$/.test(name)
  const load = useAction(async () => {
    const bytes = await call('admin:attachment', { id })
    setUrl(URL.createObjectURL(new Blob([bytes], { type: video ? 'video/webm' : 'image/png' })))
  })
  if (!url) {
    return (
      <div className="mt-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={load.pending}
          onClick={() => void load.run()}
        >
          {load.pending ? 'Loading…' : video ? 'Show recording' : 'Show screenshot'}
        </Button>
        {load.error ? <p className="mt-1 text-2xs text-danger">{load.error}</p> : null}
      </div>
    )
  }
  return video ? (
    <video src={url} controls className="mt-3 max-h-72 w-full rounded-lg bg-black" />
  ) : (
    <img
      src={url}
      alt="Attached screenshot"
      className="mt-3 max-h-72 rounded-lg ring-1 ring-line"
    />
  )
}
