import { useEffect, useMemo, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import {
  formatRanges,
  parseRanges,
  planBook,
  printState,
  type LogbookEntry,
  type LogbookSubject,
  type PrintedLog,
} from '@shared/logbook'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Input } from '@/design/Form'
import { useToast } from '@/design/Toast'
import { call } from '@/lib/ipc'
import { cn } from '@/lib/cn'
import { loadPrinted, recordPrinted } from './store'

const KIND_LABEL = {
  cover: 'Cover',
  contents: 'Contents',
  divider: 'Divider',
  log: 'Entry log',
  front: 'Question',
  back: 'Solutions',
} as const

const DAY = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short' })

/**
 * Printing logbook pages (D-086). Pick pages by footer number ("1-4, 7"), or take what is new
 * since the last print. Pages already in the binder are flagged, never blocked: reprinting is
 * the student's call.
 */
export function PrintDialog({
  subject,
  entries,
  open,
  onOpenChange,
}: {
  subject: LogbookSubject
  entries: LogbookEntry[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const toast = useToast()
  const pages = useMemo(() => planBook(subject, entries), [subject, entries])
  const numbered = pages.filter((p) => p.pg !== null)
  const max = numbered.length
  const [printed, setPrinted] = useState<PrintedLog>({})
  const [text, setText] = useState('')
  const [cover, setCover] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    void loadPrinted(subject.key).then((log) => {
      setPrinted(log)
      const fresh = numbered.filter((p) => printState(p, log) !== 'printed').map((p) => p.pg ?? 0)
      setText(formatRanges(fresh))
      setCover(!log['cover'])
    })
    // Only when the dialog opens: picking pages afterwards is the student's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, subject.key])

  const chosen = parseRanges(text, max)
  const chosenSet = new Set(chosen)
  const fresh = numbered.filter((p) => printState(p, printed) !== 'printed').map((p) => p.pg ?? 0)
  const done = numbered.filter((p) => printState(p, printed) === 'printed').map((p) => p.pg ?? 0)
  const again = chosen.filter((n) => done.includes(n))
  const lastAt = Math.max(0, ...Object.values(printed).map((v) => v.at))

  const toggle = (pg: number): void => {
    const next = new Set(chosenSet)
    if (next.has(pg)) next.delete(pg)
    else next.add(pg)
    setText(formatRanges([...next]))
  }

  const run = async (mode: 'open' | 'save'): Promise<void> => {
    if (!chosen.length && !cover) return
    setBusy(mode === 'open' ? 'Laying out the pages…' : 'Saving…')
    try {
      const path = await call('logbook:pdf', { subject: subject.key, pages: chosen, cover, mode })
      if (!path) return
      const sent = pages.filter((p) => (p.kind === 'cover' ? cover : chosenSet.has(p.pg ?? -1)))
      setPrinted(await recordPrinted(subject.key, printed, sent))
      toast({
        title: mode === 'open' ? 'Opened in your PDF viewer' : 'Saved',
        description:
          mode === 'open'
            ? 'Print double-sided from there, or share it to your iPad with AirDrop.'
            : path,
        tone: 'success',
      })
      onOpenChange(false)
    } catch (error) {
      toast({
        title: 'Could not make the PDF',
        description: error instanceof Error ? error.message : undefined,
        tone: 'info',
      })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Print · ${subject.name} logbook`}
      description="Prints double-sided: each question’s solutions land on the back of its sheet."
      width={680}
      footer={
        <>
          <span className="mr-auto text-ui text-ink-2">
            {chosen.length + (cover ? 1 : 0)} page{chosen.length + (cover ? 1 : 0) === 1 ? '' : 's'}
          </span>
          <Button
            icon={<Download className="size-4" />}
            disabled={Boolean(busy) || (!chosen.length && !cover)}
            onClick={() => void run('save')}
          >
            Save PDF
          </Button>
          <Button
            variant="primary"
            icon={<Printer className="size-4" />}
            disabled={Boolean(busy) || (!chosen.length && !cover)}
            onClick={() => void run('open')}
          >
            {busy ?? 'Print'}
          </Button>
        </>
      }
    >
      {done.length ? (
        <div className="mb-3 rounded-xl bg-blue-soft px-3 py-2.5 text-ui text-ink">
          You printed pages <b>{formatRanges(done)}</b>
          {lastAt ? ` (last on ${DAY.format(lastAt)})` : ''}.{' '}
          {fresh.length ? (
            <>
              New or changed since then: <b>{formatRanges(fresh)}</b>.
            </>
          ) : (
            'Nothing new since then.'
          )}
          {again.length ? (
            <span className="mt-1 block text-ink-2">
              Pages {formatRanges(again)} are already in your binder. They’ll print again, which is
              fine if you want fresh copies.
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`e.g. 1-4, 7 (of ${max})`}
          className="w-56"
          aria-label="Pages to print"
        />
        <Chip onClick={() => setText(formatRanges(fresh))} disabled={!fresh.length}>
          New only{fresh.length ? ` (${fresh.length})` : ''}
        </Chip>
        <Chip onClick={() => setText(max ? `1-${max}` : '')}>All {max}</Chip>
        <Chip onClick={() => setText('')}>None</Chip>
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-ui text-ink-2">
          <input type="checkbox" checked={cover} onChange={(e) => setCover(e.target.checked)} />
          Cover
        </label>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {numbered.map((p) => {
          const state = printState(p, printed)
          const on = chosenSet.has(p.pg ?? 0)
          return (
            <button
              key={p.sig}
              type="button"
              onClick={() => toggle(p.pg ?? 0)}
              className={cn(
                'flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-2xs ring-1 transition active:scale-[0.98]',
                on
                  ? 'bg-ink text-surface ring-ink'
                  : 'bg-surface text-ink-2 ring-line hover:bg-hover',
              )}
            >
              <span
                className="flex size-6 shrink-0 items-center justify-center rounded-md text-2xs font-bold text-white"
                style={{ background: subject.colour }}
              >
                {p.pg}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {KIND_LABEL[p.kind]}
                {p.number ? ` ${p.number}` : p.area ? ` ${p.area.n}` : ''}
              </span>
              {state !== 'printed' ? (
                <span
                  className={cn(
                    'rounded px-1 text-[0.625rem] font-semibold',
                    state === 'new' ? 'bg-success text-white' : 'bg-warn text-white',
                  )}
                >
                  {state === 'new' ? 'New' : 'Updated'}
                </span>
              ) : (
                <span className={cn('text-[0.625rem]', on ? 'text-surface/70' : 'text-ink-3')}>
                  Printed
                </span>
              )}
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}

function Chip({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="h-8 rounded-full bg-sunken px-3 text-2xs font-medium text-ink-2 transition hover:bg-hover hover:text-ink active:scale-95 disabled:opacity-40"
    >
      {children}
    </button>
  )
}
