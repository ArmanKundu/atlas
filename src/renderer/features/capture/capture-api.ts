import { useMemo } from 'react'
import {
  DEFAULT_TAGS,
  dayStart,
  fallbackSort,
  parseSortReply,
  plannerGroup,
  readTags,
  sortUserPrompt,
  tagById,
  type CaptureDraft,
  type CaptureTag,
  type SubjectRef,
} from '@shared/captures'
import type { Capture } from '@shared/models'
import { db, useLive } from '@/lib/api'
import { call } from '@/lib/ipc'
import { useSubjects } from '@/lib/app-state'
import { useLiveSetting } from '@/lib/settings'

const DAY = 86_400_000
const HOUR = 3_600_000

/** Which tags put a dated card on the planner by themselves. The student can change this. */
export const DEFAULT_AUTO_PLANNER = ['homework', 'exam', 'tuition']

/* ---------- Reading ---------- */

export function useTags(): [CaptureTag[], (next: CaptureTag[]) => void] {
  const [raw, set] = useLiveSetting<unknown>('capture.tags', null)
  return useMemo(() => [readTags(raw), (next: CaptureTag[]) => set(next)], [raw, set])
}

export function useAutoPlanner(): [string[], (next: string[]) => void] {
  const [value, set] = useLiveSetting<string[] | null>('capture.autoPlanner', null)
  return [Array.isArray(value) ? value : DEFAULT_AUTO_PLANNER, set]
}

/** Every card, newest first, including done and archived ones (views filter). */
export function useCards() {
  return useLive(['captures'], () => db.list('captures', { orderBy: 'createdAt', desc: true }))
}

/** What the sorter needs to know: the tags, and the subjects the student studies. */
export function useSortContext(): { tags: CaptureTag[]; subjects: SubjectRef[] } {
  const [tags] = useTags()
  const subjects = useSubjects()
  return useMemo(
    () => ({ tags, subjects: subjects.map((s) => ({ id: s.id, name: s.name })) }),
    [tags, subjects],
  )
}

/* ---------- Adding ---------- */

export interface AddOptions {
  source: Capture['source']
  /** Force every card into this tag (the student picked one before sending). */
  forceTag?: string | null
  autoPlanner: string[]
}

function toRow(d: CaptureDraft, raw: string, o: AddOptions, ai: boolean) {
  return {
    rawText: raw,
    title: d.title,
    bodyMd: d.notes || null,
    tag: o.forceTag ?? d.tag,
    subjectId: d.subjectId,
    dueAt: d.dueAt,
    allDay: d.allDay,
    subtasks: d.subtasks,
    source: o.source,
    ai,
    pinned: true,
  }
}

/**
 * Saves a note as cards straight away (sorted by the offline rules, so nothing waits on the AI
 * and nothing is lost), then lets the AI sort it properly and updates the same cards. `refined`
 * resolves to the final cards.
 */
export async function addNote(
  text: string,
  ctx: { tags: CaptureTag[]; subjects: SubjectRef[] },
  options: AddOptions,
): Promise<{ rows: Capture[]; refined: Promise<Capture[]> }> {
  const raw = text.trim()
  const now = Date.now()
  let drafts = fallbackSort(raw, { now, ...ctx })
  if (drafts.length === 0 && raw)
    drafts = [
      {
        title: raw.slice(0, 120),
        tag: ctx.tags.some((t) => t.id === 'other') ? 'other' : (ctx.tags[0]?.id ?? 'other'),
        subjectId: null,
        dueAt: null,
        allDay: true,
        subtasks: [],
        notes: '',
      },
    ]
  const rows: Capture[] = []
  for (const d of drafts) rows.push(await db.create('captures', toRow(d, raw, options, false)))
  return { rows, refined: refine(rows, raw, ctx, options) }
}

async function refine(
  rows: Capture[],
  raw: string,
  ctx: { tags: CaptureTag[]; subjects: SubjectRef[] },
  options: AddOptions,
): Promise<Capture[]> {
  let final = rows
  try {
    const reply = await call('ai:complete', {
      task: 'capture_sort',
      prompt: sortUserPrompt(raw, { now: Date.now(), ...ctx }),
    })
    const drafts = parseSortReply(reply.text, ctx)
    if (drafts && drafts.length > 0) {
      if (drafts.length === rows.length) {
        final = []
        for (const [i, d] of drafts.entries()) {
          const row = rows[i] as Capture
          final.push(
            await db.update('captures', row.id, {
              title: d.title,
              bodyMd: d.notes || null,
              tag: options.forceTag ?? d.tag,
              subjectId: d.subjectId,
              dueAt: d.dueAt,
              allDay: d.allDay,
              subtasks: d.subtasks,
              ai: true,
            }),
          )
        }
      } else {
        for (const row of rows) await db.remove('captures', row.id)
        final = []
        for (const d of drafts)
          final.push(await db.create('captures', toRow(d, raw, options, true)))
      }
    }
  } catch {
    // The AI is not signed in or failed: the offline sort stands.
  }
  // Dated cards of the chosen tags go on the planner by themselves (and can be switched off).
  const planned: Capture[] = []
  for (const row of final) {
    planned.push(
      row.dueAt !== null && options.autoPlanner.includes(row.tag)
        ? await setOnPlanner(row, true)
        : row,
    )
  }
  return planned
}

/** "Clean up": the same note, tidied and laid out. Throws if the AI cannot be reached. */
export async function cleanUp(text: string): Promise<string> {
  const reply = await call('ai:complete', { task: 'capture_clean', prompt: text })
  return reply.text
    .replace(/^```(?:markdown|md)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim()
}

/* ---------- The planner toggle ---------- */

function eventKind(card: Capture): 'exam' | 'sac' | 'due' {
  if (card.tag !== 'exam') return 'due'
  return /\bsac\b/i.test(card.title) ? 'sac' : 'exam'
}

function eventFields(card: Capture) {
  const start = card.dueAt === null ? 0 : card.allDay ? dayStart(card.dueAt) : card.dueAt
  return {
    title: card.title,
    startsAt: start,
    endsAt: start + (card.allDay ? DAY : HOUR),
    allDay: card.allDay,
    subjectId: card.subjectId,
    kind: eventKind(card),
    notes: card.subtasks.length ? card.subtasks.map((s) => `- ${s.text}`).join('\n') : null,
    done: card.done,
  }
}

/**
 * Puts a card on the planner (a to-do in the side column, plus an all-day marker on its due date)
 * or takes it off again. Switching off removes only what this card made; the card stays.
 */
export async function setOnPlanner(card: Capture, on: boolean): Promise<Capture> {
  if (on === card.onPlanner) return card
  if (on) {
    const todo = await db.create('todos', {
      title: card.title,
      groupName: plannerGroup(card.dueAt, Date.now()),
      dueAt: card.dueAt,
      subjectId: card.subjectId,
      done: card.done,
    })
    let eventId: string | null = null
    if (card.dueAt !== null) {
      const event = await db.create('calendarEvents', { source: 'planner', ...eventFields(card) })
      eventId = event.id
    }
    return db.update('captures', card.id, { onPlanner: true, todoId: todo.id, eventId })
  }
  if (card.todoId) await db.remove('todos', card.todoId)
  if (card.eventId) await db.remove('calendarEvents', card.eventId)
  return db.update('captures', card.id, { onPlanner: false, todoId: null, eventId: null })
}

/** Saves changes to a card and carries them over to its planner items. */
export async function editCard(
  card: Capture,
  patch: Partial<
    Pick<
      Capture,
      'title' | 'tag' | 'subjectId' | 'dueAt' | 'allDay' | 'bodyMd' | 'subtasks' | 'pinned'
    >
  >,
): Promise<Capture> {
  const next = await db.update('captures', card.id, patch)
  if (next.onPlanner) {
    if (next.todoId)
      await db
        .update('todos', next.todoId, {
          title: next.title,
          dueAt: next.dueAt,
          subjectId: next.subjectId,
          groupName: plannerGroup(next.dueAt, Date.now()),
        })
        .catch(() => undefined)
    if (next.eventId && next.dueAt !== null)
      await db.update('calendarEvents', next.eventId, eventFields(next)).catch(() => undefined)
    // A date was added to a card that had none: now there is something to mark on the grid.
    if (!next.eventId && next.dueAt !== null) {
      const event = await db.create('calendarEvents', { source: 'planner', ...eventFields(next) })
      return db.update('captures', next.id, { eventId: event.id })
    }
  }
  return next
}

/** Ticks a card on or off, and its planner to-do and marker with it. */
export async function setDone(card: Capture, done: boolean): Promise<Capture> {
  const next = await db.update('captures', card.id, { done, doneAt: done ? Date.now() : null })
  if (next.todoId) await db.update('todos', next.todoId, { done }).catch(() => undefined)
  if (next.eventId) await db.update('calendarEvents', next.eventId, { done }).catch(() => undefined)
  return next
}

export async function toggleSubtask(card: Capture, index: number): Promise<Capture> {
  const subtasks = card.subtasks.map((s, i) => (i === index ? { ...s, done: !s.done } : s))
  return db.update('captures', card.id, { subtasks })
}

/** Moves a card to the archive (and off the planner). Reversible with `unarchive`. */
export async function archive(card: Capture): Promise<Capture> {
  const off = card.onPlanner ? await setOnPlanner(card, false) : card
  return db.update('captures', off.id, { archived: true })
}

export async function unarchive(card: Capture): Promise<Capture> {
  return db.update('captures', card.id, { archived: false })
}

export { DEFAULT_TAGS, tagById }

/* ---------- How the floating windows look (the student's choices) ---------- */

export interface Look {
  /** How strong the glass tint is, 0 (clear) to 100 (almost solid). */
  glass: number
  font: 'sans' | 'serif' | 'mono' | 'hand'
  size: 's' | 'm' | 'l'
  /** Stickies take their tag's colour. */
  tinted: boolean
  /** Stickies stay above other windows. */
  float: boolean
}

export const DEFAULT_LOOK: Look = { glass: 40, font: 'sans', size: 'm', tinted: true, float: true }

const FONTS: Record<Look['font'], string> = {
  sans: "'Inter Variable', system-ui, sans-serif",
  serif: "'Newsreader Variable', Georgia, serif",
  mono: "'JetBrains Mono Variable', ui-monospace, monospace",
  hand: "'Caveat', cursive",
}
const SIZES: Record<Look['size'], string> = { s: '12.5px', m: '14px', l: '16px' }

export function useLook(): [Look, (next: Look) => void] {
  const [raw, set] = useLiveSetting<Partial<Look> | null>('capture.look', null)
  return useMemo(() => [{ ...DEFAULT_LOOK, ...(raw ?? {}) }, set], [raw, set])
}

/** CSS variables and fonts for a floating window, from the look. */
export function lookStyle(look: Look, tint?: string): Record<string, string> {
  return {
    '--glass': String(Math.min(100, Math.max(0, look.glass)) / 100),
    ...(look.tinted && tint ? { '--tint': tint } : {}),
    fontFamily: FONTS[look.font],
    fontSize: look.font === 'hand' ? `calc(${SIZES[look.size]} * 1.25)` : SIZES[look.size],
  }
}
