import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  BookOpen,
  CalendarCheck,
  CalendarPlus,
  Check,
  ClipboardCheck,
  GraduationCap,
  Hash,
  Tag,
  X,
  type LucideIcon,
} from 'lucide-react'
import { dueLabel, tagById, type CaptureTag, type DueTone } from '@shared/captures'
import type { Capture, Subject } from '@shared/models'
import { SubjectDot } from '@/design/Form'
import { cn } from '@/lib/cn'
import { archive, editCard, setDone, setOnPlanner, toggleSubtask } from './capture-api'

const TAG_ICONS: Record<string, LucideIcon> = {
  homework: BookOpen,
  tuition: GraduationCap,
  exam: ClipboardCheck,
  other: Hash,
}

/** A tinted mono pill with a round coloured icon: the tag, in the status-pill style. */
export function TagChip({
  tag,
  className,
  onClick,
  active = true,
}: {
  tag: CaptureTag
  className?: string
  onClick?: () => void
  /** Dimmed when used as a choice that is not picked. */
  active?: boolean
}) {
  const Icon = TAG_ICONS[tag.id] ?? Tag
  const style: CSSProperties = {
    background: `color-mix(in srgb, ${tag.colour} ${active ? 16 : 7}%, transparent)`,
    color: active ? tag.colour : 'var(--atlas-ink-3)',
  }
  const body = (
    <>
      <span
        className="flex size-4 shrink-0 items-center justify-center rounded-full"
        style={{ background: active ? tag.colour : 'var(--atlas-ink-3)' }}
      >
        <Icon className="size-2.5 text-white" strokeWidth={2.6} aria-hidden />
      </span>
      {tag.label}
    </>
  )
  const classes = cn(
    'inline-flex h-6 items-center gap-1.5 rounded-full pr-2.5 pl-1 font-mono text-[11px] leading-none font-medium whitespace-nowrap',
    onClick && 'cursor-pointer transition-[filter] hover:brightness-95',
    className,
  )
  return onClick ? (
    <button type="button" onClick={onClick} className={classes} style={style} aria-pressed={active}>
      {body}
    </button>
  ) : (
    <span className={classes} style={style}>
      {body}
    </span>
  )
}

const DUE_COLOURS: Record<DueTone, string> = {
  none: 'var(--atlas-ink-3)',
  overdue: '#f0453a',
  today: '#f08a00',
  soon: '#2f7de1',
  later: 'var(--atlas-ink-3)',
}

/** When it is due, in the same pill style: red when overdue, orange today, blue soon. */
export function DuePill({
  card,
  now,
  className,
}: {
  card: Pick<Capture, 'dueAt' | 'allDay' | 'done'>
  now: number
  className?: string
}) {
  if (card.dueAt === null) return null
  const label = dueLabel(card.dueAt, now, card.allDay)
  const colour = card.done ? 'var(--atlas-ink-3)' : DUE_COLOURS[label.tone]
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center rounded-full px-2 font-mono text-[10.5px] leading-none font-medium whitespace-nowrap',
        card.done && 'line-through',
        className,
      )}
      style={{ background: `color-mix(in srgb, ${colour} 14%, transparent)`, color: colour }}
    >
      {label.text}
    </span>
  )
}

/** An on/off switch. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-[18px] w-[30px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40',
        checked ? 'bg-[#34c759]' : 'bg-ink-3/35',
        className,
      )}
    >
      <span
        className={cn(
          'absolute top-[2px] left-[2px] size-[14px] rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.3)] transition-transform duration-200',
          checked && 'translate-x-3',
        )}
      />
    </button>
  )
}

/** A round tick box, like Reminders. */
export function CheckCircle({
  done,
  onChange,
  label,
  colour,
}: {
  done: boolean
  onChange: (next: boolean) => void
  label: string
  colour: string
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      onClick={() => onChange(!done)}
      className="no-drag mt-[1px] flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors"
      style={{
        borderColor: done ? colour : 'color-mix(in srgb, var(--atlas-ink-3) 70%, transparent)',
        background: done ? colour : 'transparent',
      }}
    >
      {done ? <Check className="size-3 text-white" strokeWidth={3} aria-hidden /> : null}
    </button>
  )
}

/** Text that turns into a box when clicked; Enter saves, Esc cancels. */
export function EditableText({
  value,
  onSave,
  className,
  label,
}: {
  value: string
  onSave: (next: string) => void
  className?: string
  label: string
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (editing) input.current?.select()
  }, [editing])
  if (!editing)
    return (
      <span
        role="button"
        tabIndex={0}
        aria-label={`Edit ${label}`}
        onClick={() => {
          setDraft(value)
          setEditing(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            setDraft(value)
            setEditing(true)
          }
        }}
        className={cn('cursor-text', className)}
      >
        {value}
      </span>
    )
  const finish = (save: boolean): void => {
    setEditing(false)
    const next = draft.trim()
    if (save && next && next !== value) onSave(next)
  }
  return (
    <input
      ref={input}
      value={draft}
      aria-label={label}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true)
        if (e.key === 'Escape') {
          e.stopPropagation()
          finish(false)
        }
      }}
      className={cn(
        'no-drag w-full min-w-0 rounded bg-white/50 px-1 outline-none dark:bg-white/10',
        className,
      )}
    />
  )
}

/**
 * One card in a list or on a sticky: tick box, title, parts, due pill, subject, and the
 * "On planner" switch. Everything saves as it is changed.
 */
export function CardRow({
  card,
  tags,
  subjects,
  now,
  compact = false,
  showTag = false,
  highlight = false,
  trailing,
}: {
  card: Capture
  tags: CaptureTag[]
  subjects: Subject[]
  now: number
  compact?: boolean
  showTag?: boolean
  highlight?: boolean
  trailing?: ReactNode
}) {
  const tag = tagById(tags, card.tag)
  const subject = subjects.find((s) => s.id === card.subjectId)
  const parts = card.subtasks
  const doneParts = parts.filter((p) => p.done).length
  return (
    <div
      className={cn(
        'group relative flex items-start gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/40 dark:hover:bg-white/[0.06]',
        highlight && 'bg-white/50 ring-1 ring-white/70 dark:bg-white/10 dark:ring-white/15',
      )}
    >
      <CheckCircle
        done={card.done}
        label={`Done: ${card.title}`}
        colour={tag.colour}
        onChange={(done) => void setDone(card, done)}
      />
      <div className="min-w-0 flex-1">
        <EditableText
          value={card.title}
          label={`title of ${card.title}`}
          onSave={(title) => void editCard(card, { title })}
          className={cn(
            'block leading-[1.35] break-words',
            compact ? 'text-[13px]' : 'text-ui',
            card.done && 'text-ink-3 line-through',
          )}
        />
        {parts.length > 0 ? (
          <ul className="mt-1 flex flex-col gap-0.5">
            {parts.map((part, i) => (
              <li key={`${part.text}-${i}`} className="flex items-center gap-1.5">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={part.done}
                  aria-label={part.text}
                  onClick={() => void toggleSubtask(card, i)}
                  className="no-drag flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border border-ink-3/60"
                  style={
                    part.done ? { background: tag.colour, borderColor: tag.colour } : undefined
                  }
                >
                  {part.done ? (
                    <Check className="size-2.5 text-white" strokeWidth={3} aria-hidden />
                  ) : null}
                </button>
                <span
                  className={cn('text-[12px] text-ink-2', part.done && 'text-ink-3 line-through')}
                >
                  {part.text}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {showTag ? <TagChip tag={tag} /> : null}
          <DuePill card={card} now={now} />
          {subject ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-ink-3">
              <SubjectDot colour={subject.colour} />
              {subject.name}
            </span>
          ) : null}
          {parts.length > 0 ? (
            <span className="font-mono text-[10.5px] text-ink-3">
              {doneParts}/{parts.length}
            </span>
          ) : null}
        </div>
      </div>
      <div className="no-drag flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <button
          type="button"
          aria-label={card.onPlanner ? 'Take off the planner' : 'Put on the planner'}
          aria-pressed={card.onPlanner}
          title={card.onPlanner ? 'On planner: click to take off' : 'Put on planner'}
          onClick={() => void setOnPlanner(card, !card.onPlanner)}
          className={cn(
            'flex size-6 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10',
            card.onPlanner ? 'text-[#34c759]' : 'text-ink-3',
          )}
        >
          {card.onPlanner ? (
            <CalendarCheck className="size-3.5" aria-hidden />
          ) : (
            <CalendarPlus className="size-3.5" aria-hidden />
          )}
        </button>
        <button
          type="button"
          aria-label={`Remove ${card.title}`}
          title="Remove"
          onClick={() => void archive(card)}
          className="flex size-6 items-center justify-center rounded-md text-ink-3 hover:bg-black/5 hover:text-ink dark:hover:bg-white/10"
        >
          <X className="size-3.5" aria-hidden />
        </button>
        {trailing}
      </div>
      {card.onPlanner ? (
        <span
          aria-hidden
          title="On the planner"
          className="absolute top-2.5 right-2 size-1.5 rounded-full bg-[#34c759] group-hover:hidden"
        />
      ) : null}
    </div>
  )
}
