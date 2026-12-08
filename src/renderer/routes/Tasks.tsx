import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ChevronDown, Pause, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react'
import {
  BOARD_KIND_LABEL,
  BOARD_KINDS,
  BOARD_SUBJECTS,
  type BoardCampaign,
  type BoardCampaignInput,
  type BoardJob,
  type BoardKind,
  type BoardStatus,
  boardExamLabel,
} from '@shared/board'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Badge, Field, Input, Select } from '@/design/Form'
import { EmptyState, ErrorState, SkeletonList } from '@/design/States'
import { useToast } from '@/design/Toast'
import { useSharedStatus } from '@/features/shared/useSharedStatus'
import { changed, useAction, useLive } from '@/lib/api'
import { call } from '@/lib/ipc'

const subjectName = (s: string): string =>
  s
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')

const years = (c: { yearFrom: number; yearTo: number }): string =>
  c.yearFrom <= 2002 && c.yearTo >= 2100
    ? 'Every year'
    : c.yearTo >= 2100
      ? `${c.yearFrom} on`
      : c.yearFrom === c.yearTo
        ? String(c.yearFrom)
        : `${c.yearFrom}–${c.yearTo}`

const campaignJob = (c: BoardCampaign): BoardJob => ({
  campaignId: c.id,
  docId: null,
  label: `${BOARD_KIND_LABEL[c.kind].verb} all ${subjectName(c.subject)}`,
})

/** The runner's state, checked every 2 seconds while the page is open. */
function useBoardStatus(): BoardStatus | undefined {
  const [status, setStatus] = useState<BoardStatus>()
  useEffect(() => {
    let alive = true
    const tick = (): void => {
      void call('board:status').then((s) => {
        if (alive) setStatus(s)
      })
    }
    tick()
    const timer = window.setInterval(tick, 2000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [])
  return status
}

/**
 * Tasks (D-092): friends fill the VCAA question bank on their own Claude plan. The admin decides
 * what is on the board; everyone else picks a subject (or one exam) and clicks.
 */
export function Tasks() {
  const shared = useSharedStatus()
  const status = useBoardStatus()
  const board = useLive(['board'], () => call('board:overview'))
  const [editing, setEditing] = useState<BoardCampaign | 'new' | null>(null)
  const toast = useToast()
  const start = useAction(async (jobs: BoardJob[]) => {
    await call('board:start', { jobs })
    toast({
      title: 'Added to your tasks',
      description: 'It runs in the background while Atlas is open.',
    })
  })

  // Progress moves while work runs: refresh the board now and then.
  const running = status?.state === 'running'
  const saved = status?.saved ?? 0
  useEffect(() => {
    if (running) changed('board')
  }, [running, saved])

  const s = shared.data
  if (s && (!s.signedIn || s.access !== 'approved')) {
    return (
      <Shell>
        <EmptyState
          eyebrow="Tasks"
          title="Sign in to the shared library to help"
          action={
            <Link to="/shared">
              <Button variant="primary">Open the shared library</Button>
            </Link>
          }
        >
          Tasks use your own Claude plan to transcribe VCAA exams for everyone. You need an approved
          shared-library account first.
        </EmptyState>
      </Shell>
    )
  }

  const isAdmin = Boolean(s?.isAdmin)
  const campaigns = board.data ?? []

  return (
    <Shell>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[2rem] leading-10 font-semibold tracking-[-0.03em] text-ink">
            Tasks
          </h1>
          <p className="mt-1 max-w-[62ch] text-[0.9375rem] text-ink-2">
            Help build Atlas’s VCAA question bank with your own Claude plan. Pick a subject or one
            exam and click: it keeps going in the background while Atlas is open, even with the
            window closed. Results only ever fill gaps, and are checked again later.
          </p>
        </div>
        {isAdmin ? (
          <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
            New task
          </Button>
        ) : null}
      </div>

      {status ? <Runner status={status} /> : null}
      {start.error ? <p className="mt-3 text-danger">{start.error}</p> : null}

      {board.error ? (
        <ErrorState className="mt-8" onRetry={board.reload}>
          {board.error}
        </ErrorState>
      ) : board.loading && !board.data ? (
        <div className="mt-8">
          <SkeletonList rows={4} />
        </div>
      ) : (
        BOARD_KINDS.map((kind) => {
          const list = campaigns.filter((c) => c.kind === kind)
          if (!list.length) return null
          const open = list.filter((c) => c.open && c.pending > 0)
          return (
            <section key={kind} className="mt-10">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="text-[1.0625rem] leading-5 font-semibold tracking-[-0.01em] text-ink">
                    {BOARD_KIND_LABEL[kind].title}
                  </h2>
                  <p className="mt-0.5 max-w-[70ch] text-2xs text-ink-3">
                    {BOARD_KIND_LABEL[kind].blurb}
                  </p>
                </div>
                {open.length > 1 ? (
                  <Button
                    size="sm"
                    icon={<Play className="size-3.5" />}
                    disabled={start.pending}
                    onClick={() => void start.run(open.map(campaignJob))}
                  >
                    Do everything
                  </Button>
                ) : null}
              </div>
              <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-2.5">
                {list.map((c) => (
                  <CampaignCard
                    key={c.id}
                    campaign={c}
                    isAdmin={isAdmin}
                    busy={start.pending}
                    onStart={(jobs) => void start.run(jobs)}
                    onEdit={() => setEditing(c)}
                  />
                ))}
              </ul>
            </section>
          )
        })
      )}

      {editing ? (
        <CampaignEditor
          campaign={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[980px] px-8 py-10">{children}</div>
    </div>
  )
}

const STATE_TEXT: Record<BoardStatus['state'], string> = {
  idle: 'Nothing running',
  running: 'Working',
  waiting: 'Waiting for your Claude limit to reset',
  paused: 'Paused',
  no_claude: 'Claude Code is not installed',
  signed_out: 'Not signed in to the shared library',
}

/** What is running on this computer, with Stop / Pause / Resume. */
function Runner({ status }: { status: BoardStatus }) {
  const [showLog, setShowLog] = useState(false)
  const act = useAction(async (what: 'stop' | 'pause' | 'resume') => {
    if (what === 'resume') await call('board:resume')
    else await call('board:stop', { keep: what === 'pause' })
  })
  if (status.state === 'idle' && !status.queue.length && !status.log.length) return null
  const cur = status.current
  const pct = cur && cur.total ? Math.round((cur.done / cur.total) * 100) : 0
  const until = status.waitingUntil
    ? new Date(status.waitingUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : null
  const active = status.state === 'running' || status.state === 'waiting'
  return (
    <section className="mt-6 rounded-[16px] p-4 ring-1 ring-line ring-inset">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-medium text-ink">
            {status.state === 'running' ? (
              <span className="size-2 animate-pulse rounded-full bg-success" aria-hidden />
            ) : null}
            {STATE_TEXT[status.state]}
            {until ? (
              <span className="font-normal text-ink-3">· trying again at {until}</span>
            ) : null}
          </p>
          <p className="mt-0.5 text-2xs text-ink-3 tabular-nums">
            {status.saved} saved this session
            {status.failed ? ` · ${status.failed} to retry later` : ''}
            {status.queue.length ? ` · ${status.queue.length} in the queue` : ''}
          </p>
          {status.state === 'no_claude' ? (
            <p className="mt-1 text-2xs text-ink-2">
              Install Claude Code, then open Terminal, run <code>claude</code> once to sign in, and
              press Resume.
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 gap-1.5">
          {active ? (
            <Button
              size="sm"
              icon={<Pause className="size-3.5" />}
              disabled={act.pending}
              onClick={() => void act.run('pause')}
            >
              Pause
            </Button>
          ) : status.queue.length ? (
            <Button
              size="sm"
              variant="primary"
              icon={<Play className="size-3.5" />}
              disabled={act.pending}
              onClick={() => void act.run('resume')}
            >
              Resume
            </Button>
          ) : null}
          {status.queue.length ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<Square className="size-3.5" />}
              disabled={act.pending}
              onClick={() => void act.run('stop')}
            >
              Stop all
            </Button>
          ) : null}
        </div>
      </div>
      {cur ? (
        <div className="mt-3">
          <div className="flex justify-between text-2xs text-ink-2">
            <span>{cur.label}</span>
            <span className="tabular-nums">
              {cur.done} / {cur.total}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-active">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      ) : null}
      {status.queue.length ? (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {status.queue.map((j) => (
            <li key={`${j.campaignId}-${j.docId ?? 'all'}`}>
              <Badge>{j.label}</Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {status.log.length ? (
        <div className="mt-3">
          <button
            type="button"
            className="flex items-center gap-1 text-2xs text-ink-3 hover:text-ink"
            onClick={() => setShowLog((v) => !v)}
          >
            <ChevronDown
              className={`size-3.5 transition-transform ${showLog ? '' : '-rotate-90'}`}
              aria-hidden
            />
            Activity
          </button>
          {showLog ? (
            <pre className="mt-2 max-h-48 overflow-y-auto rounded-md bg-sunken p-2.5 text-2xs whitespace-pre-wrap text-ink-2">
              {status.log.slice().reverse().join('\n')}
            </pre>
          ) : null}
        </div>
      ) : null}
      {act.error ? <p className="mt-2 text-danger">{act.error}</p> : null}
    </section>
  )
}

function CampaignCard({
  campaign: c,
  isAdmin,
  busy,
  onStart,
  onEdit,
}: {
  campaign: BoardCampaign
  isAdmin: boolean
  busy: boolean
  onStart: (jobs: BoardJob[]) => void
  onEdit: () => void
}) {
  const [open, setOpen] = useState(false)
  const done = c.total - c.pending
  const pct = c.total ? Math.round((done / c.total) * 100) : 100
  const finished = c.pending === 0
  const verb = BOARD_KIND_LABEL[c.kind].verb
  return (
    <li className="flex flex-col rounded-[16px] p-3.5 ring-1 ring-line ring-inset">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-medium text-ink">
            {subjectName(c.subject)}
            {!c.open ? <Badge tone="warn">Closed</Badge> : null}
          </p>
          <p className="text-2xs text-ink-3">
            {years(c)}
            {c.note ? ` · ${c.note}` : ''}
          </p>
        </div>
        {isAdmin ? (
          <button
            type="button"
            aria-label={`Edit ${subjectName(c.subject)}`}
            className="rounded-md p-1 text-ink-3 hover:bg-hover hover:text-ink"
            onClick={onEdit}
          >
            <Pencil className="size-3.5" />
          </button>
        ) : null}
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-active">
        <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 text-2xs text-ink-2 tabular-nums">
        {c.total === 0
          ? 'No questions yet'
          : finished
            ? `Done · ${c.total} questions`
            : `${c.pending} of ${c.total} questions left · ${c.examsLeft} exam${c.examsLeft === 1 ? '' : 's'}`}
        {c.claimed ? ` · ${c.claimed} being worked on` : ''}
      </p>
      <div className="mt-3 flex items-center gap-1.5">
        {finished ? (
          <Badge tone="success">Done</Badge>
        ) : (
          <Button
            size="sm"
            variant="primary"
            disabled={busy || !c.open}
            onClick={() => onStart([campaignJob(c)])}
          >
            {verb} all {subjectName(c.subject)}
          </Button>
        )}
        {c.total ? (
          <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)}>
            {open ? 'Hide exams' : 'Exams'}
          </Button>
        ) : null}
      </div>
      {open ? <ExamList campaign={c} busy={busy} onStart={onStart} /> : null}
    </li>
  )
}

/** Every exam in a campaign, newest first, with a button each. */
function ExamList({
  campaign: c,
  busy,
  onStart,
}: {
  campaign: BoardCampaign
  busy: boolean
  onStart: (jobs: BoardJob[]) => void
}) {
  const exams = useLive(['board'], () => call('board:exams', { campaignId: c.id }), [c.id])
  if (exams.error) return <p className="mt-2 text-2xs text-danger">{exams.error}</p>
  if (!exams.data) return <p className="mt-2 text-2xs text-ink-3">Loading exams…</p>
  const verb = BOARD_KIND_LABEL[c.kind].verb
  return (
    <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto border-t border-line">
      {exams.data.map((e) => {
        const label = boardExamLabel(e)
        return (
          <li key={e.docId} className="flex items-center justify-between gap-2 py-1.5">
            <span className="min-w-0 text-2xs">
              <span className="text-ink">{label}</span>
              <span className="text-ink-3 tabular-nums">
                {' '}
                · {e.pending ? `${e.pending} of ${e.total} left` : `${e.total} questions`}
              </span>
            </span>
            {e.pending === 0 ? (
              <Badge tone="success">Done</Badge>
            ) : e.claimed ? (
              <Badge tone="blue">In progress</Badge>
            ) : (
              <Button
                size="sm"
                disabled={busy || !c.open}
                onClick={() =>
                  onStart([
                    {
                      campaignId: c.id,
                      docId: e.docId,
                      label: `${verb} ${subjectName(c.subject)} ${label}`,
                    },
                  ])
                }
              >
                {verb}
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Admin only: add, change, close or delete a task on the board. */
function CampaignEditor({
  campaign,
  onClose,
}: {
  campaign: BoardCampaign | null
  onClose: () => void
}) {
  const [form, setForm] = useState<BoardCampaignInput>(() => ({
    ...(campaign ? { id: campaign.id } : {}),
    kind: campaign?.kind ?? 'transcribe',
    subject: (campaign?.subject as BoardCampaignInput['subject']) ?? 'chemistry',
    yearFrom: campaign?.yearFrom ?? 2002,
    yearTo: Math.min(campaign?.yearTo ?? 2100, 2100),
    note: campaign?.note ?? '',
    open: campaign?.open ?? true,
    sort: campaign?.sort ?? 0,
  }))
  const save = useAction(async () => {
    await call('board:campaignSave', form)
    changed('board')
    onClose()
  })
  const remove = useAction(async () => {
    if (!campaign) return
    await call('board:campaignDelete', { id: campaign.id })
    changed('board')
    onClose()
  })
  const set = <K extends keyof BoardCampaignInput>(k: K, v: BoardCampaignInput[K]): void =>
    setForm((f) => ({ ...f, [k]: v }))
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
      title={campaign ? 'Edit task' : 'New task'}
      description="Friends see open tasks on their Tasks page and run them on their own Claude plan."
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          {campaign ? (
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 className="size-3.5" />}
              disabled={remove.pending}
              onClick={() => void remove.run()}
            >
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={save.pending} onClick={() => void save.run()}>
              Save
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kind">
          <Select value={form.kind} onChange={(e) => set('kind', e.target.value as BoardKind)}>
            {BOARD_KINDS.map((k) => (
              <option key={k} value={k}>
                {BOARD_KIND_LABEL[k].title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Subject">
          <Select
            value={form.subject}
            onChange={(e) => set('subject', e.target.value as BoardCampaignInput['subject'])}
          >
            {BOARD_SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {subjectName(s)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="From year">
          <Input
            type="number"
            value={form.yearFrom}
            onChange={(e) => set('yearFrom', Number(e.target.value) || 2002)}
          />
        </Field>
        <Field label="To year" hint="2100 means every year from then on">
          <Input
            type="number"
            value={form.yearTo}
            onChange={(e) => set('yearTo', Number(e.target.value) || 2100)}
          />
        </Field>
        <Field label="Note for friends" className="col-span-2">
          <Input
            value={form.note}
            maxLength={400}
            placeholder="e.g. Start with the newest papers"
            onChange={(e) => set('note', e.target.value)}
          />
        </Field>
        <Field label="Order" hint="Lower comes first">
          <Input
            type="number"
            value={form.sort}
            onChange={(e) => set('sort', Number(e.target.value) || 0)}
          />
        </Field>
        <label className="mt-6 flex items-center gap-2 text-ink">
          <input
            type="checkbox"
            checked={form.open}
            onChange={(e) => set('open', e.target.checked)}
          />
          Open to friends
        </label>
      </div>
      {save.error || remove.error ? (
        <p className="mt-3 text-danger">{save.error ?? remove.error}</p>
      ) : null}
    </Dialog>
  )
}
