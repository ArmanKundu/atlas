import { useMemo, useRef, useState } from 'react'
import {
  Camera,
  Check,
  ClipboardPaste,
  FileSearch,
  ImagePlus,
  Keyboard,
  PenLine,
  Search,
  Sparkles,
} from 'lucide-react'
import type { BankQuestion } from '@shared/vcaa'
import { readLiveMark, type LiveMark, type LogbookSubject } from '@shared/logbook'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'
import { Input, Textarea } from '@/design/Form'
import { Markdown } from '@/design/Markdown'
import { useToast } from '@/design/Toast'
import { useBank } from '@/features/exam/bank'
import { call } from '@/lib/ipc'
import { cn } from '@/lib/cn'
import { DrawPad, type DrawPadHandle } from './DrawPad'
import { enqueue, fileToImage, stash, toJpeg } from './store'

type QuestionMode = 'photo' | 'exam' | 'type'
type WorkMode = 'onPhoto' | 'photo' | 'draw' | 'type'

const bankLabel = (q: BankQuestion): string =>
  `${q.year ?? ''}${q.sitting === 'nht' ? ' NHT' : ''}${q.examNo ? ` Exam ${q.examNo}` : ''} · ${q.section ? `Section ${q.section} ` : ''}Q${q.number}`

/**
 * Adding one mistake (D-086): the question (photo, a past VCAA question, or typed), then what the
 * student wrote (already on the photo, a second photo, drawn here with live marking, or typed).
 * Building runs in the background, so the dialog resets straight away for the next one.
 */
/** A question boxed on a PDF (a Contour booklet, a paper) to start the entry from. */
export interface EntrySeed {
  img: string
  /** Text read from the boxed area, which helps the AI read the picture. */
  text: string
  /** "Contour CH34 [1.2] Class booklet · p. 14" */
  source: string
}

export function AddEntry({
  subject,
  open,
  onOpenChange,
  seed = null,
}: {
  subject: LogbookSubject
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Mount with a new `key` per seed: the dialog starts from it. */
  seed?: EntrySeed | null
}) {
  const toast = useToast()
  const [qMode, setQMode] = useState<QuestionMode>('photo')
  // A boxed question has no working on it: start on drawing it here.
  const [wMode, setWMode] = useState<WorkMode>(seed ? 'draw' : 'onPhoto')
  const [qImg, setQImg] = useState<string | null>(seed?.img ?? null)
  const [seedInfo, setSeedInfo] = useState<{ text: string; source: string } | null>(
    seed ? { text: seed.text, source: seed.source } : null,
  )
  const [qText, setQText] = useState('')
  const [wImg, setWImg] = useState<string | null>(null)
  const [wText, setWText] = useState('')
  const [marks, setMarks] = useState('')
  const [picked, setPicked] = useState<BankQuestion | null>(null)
  const [search, setSearch] = useState('')
  const [added, setAdded] = useState(0)
  const [live, setLive] = useState(true)
  const [liveMark, setLiveMark] = useState<LiveMark | null>(null)
  const [checking, setChecking] = useState(false)
  const [drawn, setDrawn] = useState(false)
  const pad = useRef<DrawPadHandle>(null)
  const qFile = useRef<HTMLInputElement>(null)
  const wFile = useRef<HTMLInputElement>(null)
  const bank = useBank(open && qMode === 'exam' ? subject.key : null)

  const results = useMemo(() => {
    const list = bank.data?.questions ?? []
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return list.slice(0, 30)
    return list
      .filter((q) => {
        const hay = `${bankLabel(q)} ${q.stem}`.toLowerCase()
        return words.every((w) => hay.includes(w))
      })
      .slice(0, 30)
  }, [bank.data, search])

  const reset = (): void => {
    setSeedInfo(null)
    setQImg(null)
    setQText('')
    setWImg(null)
    setWText('')
    setMarks('')
    setPicked(null)
    setLiveMark(null)
    setDrawn(false)
    pad.current?.clear()
    setWMode(qMode === 'photo' ? 'onPhoto' : 'draw')
  }

  const questionReady =
    qMode === 'photo' ? Boolean(qImg) : qMode === 'exam' ? Boolean(picked) : Boolean(qText.trim())

  const questionText = (): string =>
    picked
      ? `${picked.stem}${picked.options.length ? `\n\n${picked.options.join('\n')}` : ''}`
      : qText

  const checkLive = async (): Promise<void> => {
    if (!live || checking) return
    const snap = pad.current?.snapshot()
    if (!snap) return
    setChecking(true)
    try {
      const files = [await stash(snap, 'live.jpg')]
      if (qImg) files.unshift(await stash(qImg, 'live-question.jpg'))
      const res = await call('ai:complete', {
        task: 'logbook_live',
        prompt: `Subject: VCE ${subject.name}.\n${picked?.marks || marks ? `Marks: ${picked?.marks ?? marks}\n` : ''}${
          questionText().trim()
            ? `Question:\n${questionText().slice(0, 4000)}`
            : 'Question: in the first attached photo.'
        }${picked?.reportMd ? `\n\nExaminer report:\n${picked.reportMd.slice(0, 3000)}` : ''}\n\nThe student's working is the last attached image.`,
        subjectId: null,
        files,
      })
      setLiveMark(readLiveMark(res.text))
    } catch {
      // Live marking is a bonus; a failed look is simply skipped.
    } finally {
      setChecking(false)
    }
  }

  const build = (): void => {
    const work =
      wMode === 'draw' ? (pad.current?.snapshot() ?? null) : wMode === 'photo' ? wImg : null
    const total = picked?.marks ?? (marks ? Number(marks) : null)
    enqueue(
      {
        subject,
        questionImg: qMode === 'photo' ? qImg : null,
        questionText:
          qMode === 'photo'
            ? seedInfo && qImg === seed?.img
              ? seedInfo.text.slice(0, 3000)
              : ''
            : questionText(),
        workImg: work,
        workText: wMode === 'type' ? wText : '',
        marks: Number.isFinite(total) ? total : null,
        guide: picked
          ? [picked.answer ? `Answer: ${picked.answer}` : '', picked.reportMd ?? '']
              .filter(Boolean)
              .join('\n\n')
          : '',
        source: picked
          ? `VCAA ${bankLabel(picked)}`
          : seedInfo && qImg === seed?.img
            ? seedInfo.source
            : '',
      },
      picked ? bankLabel(picked) : qMode === 'type' ? qText.slice(0, 40) : 'Photo question',
    )
    setAdded((n) => n + 1)
    toast({
      title: 'Building your entry',
      description: 'It lands in the right Area of Study in a moment. Add the next one.',
      tone: 'success',
    })
    reset()
  }

  const onQFiles = async (files: FileList | File[] | null): Promise<void> => {
    const file = files ? [...files][0] : undefined
    if (!file) return
    const img = await fileToImage(file)
    if (img) setQImg(img)
  }

  const paste = async (): Promise<void> => {
    try {
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'))
        if (type) {
          setQImg(await toJpeg(await item.getType(type)))
          return
        }
      }
      toast({ title: 'No picture on the clipboard', tone: 'info' })
    } catch {
      toast({ title: 'Could not read the clipboard', tone: 'info' })
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
        if (!o) setAdded(0)
      }}
      title={`Add a mistake · ${subject.name}`}
      description="Atlas reads it, marks it, files it under the right Area of Study and writes the solution."
      width={760}
      footer={
        <>
          {added ? (
            <span className="mr-auto flex items-center gap-1.5 text-ui text-ink-2">
              <Check className="size-4 text-success" /> {added} added this time
            </span>
          ) : null}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Done
          </Button>
          <Button
            variant="primary"
            icon={<Sparkles className="size-4" />}
            disabled={!questionReady}
            onClick={build}
          >
            Build entry
          </Button>
        </>
      }
    >
      <Step n={1} title="The question">
        <div className="grid grid-cols-3 gap-2">
          <BigChoice
            active={qMode === 'photo'}
            onClick={() => {
              setQMode('photo')
              setWMode('onPhoto')
            }}
            icon={<Camera />}
            label="Photo or screenshot"
          />
          <BigChoice
            active={qMode === 'exam'}
            onClick={() => {
              setQMode('exam')
              setWMode('draw')
            }}
            icon={<FileSearch />}
            label="Find a past exam question"
          />
          <BigChoice
            active={qMode === 'type'}
            onClick={() => {
              setQMode('type')
              setWMode('type')
            }}
            icon={<Keyboard />}
            label="Type it"
          />
        </div>

        {qMode === 'photo' ? (
          qImg ? (
            <div className="relative mt-3 overflow-hidden rounded-xl ring-1 ring-line">
              <img
                src={qImg}
                alt="The question"
                className="max-h-72 w-full bg-white object-contain"
              />
              <Button size="sm" className="absolute top-2 right-2" onClick={() => setQImg(null)}>
                Change
              </Button>
            </div>
          ) : (
            <DropZone
              onFiles={(f) => void onQFiles(f)}
              onClick={() => qFile.current?.click()}
              title="Drop the question here"
              hint="A photo, screenshot or PDF page. Your marked working can be on it too."
              extra={
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<ClipboardPaste className="size-3.5" />}
                  onClick={(e) => {
                    e.stopPropagation()
                    void paste()
                  }}
                >
                  Paste
                </Button>
              }
            />
          )
        ) : null}
        <input
          ref={qFile}
          type="file"
          hidden
          accept="image/*,application/pdf"
          onChange={(e) => void onQFiles(e.target.files)}
        />

        {qMode === 'exam' ? (
          <div className="mt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Year, question number or words: 2024 B3, equilibrium…"
                className="pl-8"
              />
            </div>
            <div className="mt-2 max-h-56 overflow-y-auto rounded-xl ring-1 ring-line">
              {bank.loading ? (
                <p className="p-3 text-ink-3">Loading the question bank…</p>
              ) : bank.data?.state && bank.data.state !== 'ready' ? (
                <p className="p-3 text-ink-3">
                  The VCAA question bank needs you signed in to Shared. You can still add a photo.
                </p>
              ) : results.length ? (
                results.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setPicked(q)}
                    className={cn(
                      'block w-full border-b border-line px-3 py-2 text-left last:border-0 hover:bg-hover',
                      picked?.id === q.id && 'bg-blue-soft',
                    )}
                  >
                    <span className="text-2xs font-semibold text-ink-2">
                      {bankLabel(q)}
                      {q.marks ? ` · ${q.marks} marks` : ''}
                    </span>
                    <span className="line-clamp-2 block text-ui text-ink">
                      {q.stem.replace(/[#*$\\]/g, '').slice(0, 220)}
                    </span>
                  </button>
                ))
              ) : (
                <p className="p-3 text-ink-3">No question matches.</p>
              )}
            </div>
            {picked ? (
              <div className="mt-2 max-h-48 overflow-y-auto rounded-xl bg-sunken p-3">
                <Markdown>{picked.stem}</Markdown>
              </div>
            ) : null}
          </div>
        ) : null}

        {qMode === 'type' ? (
          <Textarea
            className="mt-3"
            rows={4}
            value={qText}
            onChange={(e) => setQText(e.target.value)}
            placeholder="Type or paste the question. Use $…$ for maths."
          />
        ) : null}
      </Step>

      <Step n={2} title="What you wrote">
        <div className="grid grid-cols-4 gap-2">
          {qMode === 'photo' ? (
            <BigChoice
              small
              active={wMode === 'onPhoto'}
              onClick={() => setWMode('onPhoto')}
              icon={<Check />}
              label="It’s on the photo"
            />
          ) : null}
          <BigChoice
            small
            active={wMode === 'photo'}
            onClick={() => setWMode('photo')}
            icon={<ImagePlus />}
            label="Add a photo"
          />
          <BigChoice
            small
            active={wMode === 'draw'}
            onClick={() => setWMode('draw')}
            icon={<PenLine />}
            label="Write it here"
          />
          <BigChoice
            small
            active={wMode === 'type'}
            onClick={() => setWMode('type')}
            icon={<Keyboard />}
            label="Type it"
          />
        </div>
        {wMode === 'photo' ? (
          wImg ? (
            <div className="relative mt-3 overflow-hidden rounded-xl ring-1 ring-line">
              <img
                src={wImg}
                alt="Your working"
                className="max-h-60 w-full bg-white object-contain"
              />
              <Button size="sm" className="absolute top-2 right-2" onClick={() => setWImg(null)}>
                Change
              </Button>
            </div>
          ) : (
            <DropZone
              onFiles={(f) =>
                void (async () => {
                  const file = [...f][0]
                  if (file) setWImg(await fileToImage(file))
                })()
              }
              onClick={() => wFile.current?.click()}
              title="Drop a photo of your working"
              hint="From your iPad notes, a scan or your phone."
            />
          )
        ) : null}
        <input
          ref={wFile}
          type="file"
          hidden
          accept="image/*,application/pdf"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void fileToImage(f).then(setWImg)
          }}
        />
        {wMode === 'draw' ? (
          <div className="mt-3 grid gap-3 md:grid-cols-[1fr_220px]">
            <DrawPad
              ref={pad}
              height={340}
              onPause={() => void checkLive()}
              onChange={(empty) => setDrawn(!empty)}
            />
            <div className="rounded-xl bg-sunken p-3 text-ui">
              <label className="flex cursor-pointer items-center justify-between gap-2 font-semibold text-ink">
                Live marking
                <input
                  type="checkbox"
                  checked={live}
                  onChange={(e) => setLive(e.target.checked)}
                  className="size-4 accent-[var(--color-accent)]"
                />
              </label>
              <p className="mt-1 text-2xs text-ink-3">Marks your working each time you pause.</p>
              {checking ? <p className="mt-3 text-ink-3">Looking…</p> : null}
              {liveMark ? (
                <div className="mt-3 space-y-2">
                  <p className="text-lg font-semibold text-ink">
                    {liveMark.score}
                    <span className="text-ui text-ink-3"> / {liveMark.max || '?'}</span>
                  </p>
                  {liveMark.good.map((g) => (
                    <Markdown key={g} className="text-success">{`✓ ${g}`}</Markdown>
                  ))}
                  {liveMark.fix.map((g) => (
                    <Markdown key={g} className="text-danger">{`✗ ${g}`}</Markdown>
                  ))}
                  {liveMark.next ? (
                    <Markdown className="text-ink-2">{`**Next:** ${liveMark.next}`}</Markdown>
                  ) : null}
                </div>
              ) : !checking ? (
                <p className="mt-3 text-ink-3">
                  {drawn ? 'Pause to get marked.' : 'Start writing.'}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
        {wMode === 'type' ? (
          <Textarea
            className="mt-3"
            rows={3}
            value={wText}
            onChange={(e) => setWText(e.target.value)}
            placeholder="What you wrote in the exam, mistakes and all."
          />
        ) : null}
      </Step>

      <Step n={3} title="Marks (optional)" last>
        <div className="flex items-center gap-2 text-ui text-ink-2">
          Out of
          <Input
            type="number"
            min={1}
            max={60}
            value={picked?.marks ? String(picked.marks) : marks}
            disabled={Boolean(picked?.marks)}
            onChange={(e) => setMarks(e.target.value)}
            className="w-20"
          />
          marks. Leave blank and Atlas reads it from the question.
        </div>
      </Step>
    </Dialog>
  )
}

function Step({
  n,
  title,
  children,
  last,
}: {
  n: number
  title: string
  children: React.ReactNode
  last?: boolean
}) {
  return (
    <section className={cn('relative pl-10', !last && 'pb-5')}>
      <span className="absolute top-0 left-0 flex size-7 items-center justify-center rounded-full bg-ink text-2xs font-bold text-surface">
        {n}
      </span>
      {!last ? <span className="absolute top-8 bottom-1 left-3.5 w-px bg-line" /> : null}
      <h3 className="mb-2 pt-0.5 font-semibold text-ink">{title}</h3>
      {children}
    </section>
  )
}

/** A big, friendly choice button: easy to hit with a trackpad, a pen or a finger. */
export function BigChoice({
  active,
  onClick,
  icon,
  label,
  small,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
  small?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex flex-col items-center justify-center gap-1.5 rounded-xl px-2 text-center font-medium transition active:scale-[0.97] [&_svg]:size-5',
        small ? 'h-[68px] text-2xs' : 'h-[84px] text-ui',
        active
          ? 'bg-ink text-surface shadow-md'
          : 'bg-sunken text-ink-2 hover:bg-hover hover:text-ink',
      )}
    >
      {icon}
      {label}
    </button>
  )
}

export function DropZone({
  onFiles,
  onClick,
  title,
  hint,
  extra,
  big,
}: {
  onFiles: (files: FileList) => void
  onClick: () => void
  title: string
  hint: string
  extra?: React.ReactNode
  big?: boolean
}) {
  const [over, setOver] = useState(false)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick()}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files)
      }}
      className={cn(
        'mt-3 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed text-center transition',
        big ? 'py-9' : 'py-7',
        over
          ? 'scale-[1.01] border-blue bg-blue-soft'
          : 'border-line-strong bg-sunken/60 hover:border-ink-3',
      )}
    >
      <ImagePlus className={cn('text-ink-3', big ? 'size-8' : 'size-6')} />
      <span className="font-semibold text-ink">{title}</span>
      <span className="max-w-md text-2xs text-ink-3">{hint}</span>
      {extra}
    </div>
  )
}
