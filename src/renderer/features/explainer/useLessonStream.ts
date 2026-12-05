import { useCallback, useSyncExternalStore } from 'react'
import { parseLesson, parseLessonPartial, type Lesson, type LessonSheet } from '@shared/lesson'
import type { LessonLook } from '@shared/lesson-looks'
import { call, errorMessage, subscribe } from '@/lib/ipc'

export interface LessonRequest {
  prompt: string
  subjectId: string | null
  subject: string | null
  level: string | null
  style: 'clear' | 'fun'
  exam: boolean
  files: string[]
  sourceIds: string[]
  questionIds: string[]
  followUp: { lesson: string; scene: number } | null
  /** Let the AI use 3D models and quick checks (off when the admin turned them off). */
  models3d?: boolean
  checks?: boolean
  /** An exam walkthrough, chapter by chapter. */
  walkthrough?: boolean
  /** How the lesson looks: whiteboard, 3D, cartoon or exam walkthrough. */
  look?: LessonLook
  /** How many question pages are on the board (their gridded copies are in `files`). */
  sheetPages?: number
  quick?: boolean
  /** The screen helper: marks and a pointer go on the student's real screen. */
  screen?: boolean
}

export type StreamState =
  | { status: 'idle' }
  | { status: 'writing'; lesson: Lesson | null; chars: number }
  | { status: 'done'; lesson: Lesson; text: string; provider: string | null; tokens: number | null }
  | { status: 'error'; message: string; lesson: Lesson | null }

type OnDone = (lesson: Lesson, text: string, provider: string | null) => void

/**
 * One lesson stream for the whole app, kept outside React. A lesson keeps being written (and is
 * saved when it finishes) while the student is on another page; coming back shows it as it is.
 */
const store = {
  state: { status: 'idle' } as StreamState,
  current: null as string | null,
  text: '',
  onDone: null as OnDone | null,
  /** The student's question pages, added to the lesson as it arrives (the AI never writes them). */
  sheets: null as LessonSheet[] | null,
  listeners: new Set<() => void>(),
  wired: false,
}

const withSheets = (lesson: Lesson | null): Lesson | null =>
  lesson && store.sheets?.length ? { ...lesson, sheets: store.sheets } : lesson

function setState(next: StreamState): void {
  store.state = next
  for (const listener of store.listeners) listener()
}

function wire(): void {
  if (store.wired) return
  store.wired = true
  subscribe('explainer:delta', ({ requestId, text: chunk }) => {
    if (requestId !== store.current) return
    store.text += chunk
    setState({
      status: 'writing',
      lesson: withSheets(parseLessonPartial(store.text)),
      chars: store.text.length,
    })
  })
  subscribe('explainer:done', ({ requestId, text: full, provider, error, tokens }) => {
    if (requestId !== store.current) return
    store.current = null
    const lesson = withSheets(parseLesson(full) ?? parseLessonPartial(full))
    if (error) setState({ status: 'error', message: error, lesson })
    else if (!lesson)
      setState({
        status: 'error',
        message: "The AI didn't send back a lesson Atlas could play. Try asking again.",
        lesson: null,
      })
    else {
      setState({ status: 'done', lesson, text: full, provider, tokens: tokens ?? null })
      store.onDone?.(lesson, full, provider)
    }
  })
}

function listen(listener: () => void): () => void {
  wire()
  store.listeners.add(listener)
  return () => store.listeners.delete(listener)
}

const snapshot = (): StreamState => store.state

/** True while a lesson is being written, for a progress dot outside the Explainer. */
export function useLessonWriting(): boolean {
  return useSyncExternalStore(listen, snapshot).status === 'writing'
}

/**
 * Asks the user's AI for a lesson and reads it as it streams: `lesson` holds the scenes that are
 * complete so far, so playback can start on the first one. `onDone` is the callback given when
 * the lesson was started, so it still runs if the page has been left.
 */
export function useLessonStream(onDone?: OnDone) {
  const state = useSyncExternalStore(listen, snapshot)

  const start = useCallback(
    async (request: LessonRequest, sheets: LessonSheet[] | null = null) => {
      wire()
      store.sheets = sheets
      const requestId = `lesson-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      store.current = requestId
      store.text = ''
      store.onDone = onDone ?? null
      setState({ status: 'writing', lesson: null, chars: 0 })
      try {
        await call('explainer:generate', { requestId, ...request })
      } catch (error) {
        store.current = null
        setState({ status: 'error', message: errorMessage(error), lesson: null })
      }
    },
    [onDone],
  )

  const cancel = useCallback(() => {
    const requestId = store.current
    if (requestId) void call('explainer:cancel', { requestId }).catch(() => undefined)
  }, [])

  const reset = useCallback(() => {
    store.current = null
    store.onDone = null
    setState({ status: 'idle' })
  }, [])

  return { state, start, cancel, reset }
}
