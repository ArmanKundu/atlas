import { AnimatePresence } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  boardLesson,
  cropInPixels,
  hasBoard,
  placeCard,
  rectToScreen,
  savedLesson,
  screenMarks,
  toScreen,
  type BuddyAction,
  type BuddyInvoke,
  type Rect,
} from '@shared/buddy'
import type { Lesson, LessonSheet } from '@shared/lesson'
import { Player } from '@/features/explainer/Player'
import { prepareSheets } from '@/features/explainer/sheet-image'
import { shareLesson } from '@/features/explainer/share'
import { useLessonStream } from '@/features/explainer/useLessonStream'
import { useFeatures } from '@/features/access/useFeatures'
import { listen as listenMic, transcribe, type Listening } from '@/features/voice/mic'
import { db } from '@/lib/api'
import { useAppState } from '@/lib/app-state'
import { call, errorMessage, subscribe } from '@/lib/ipc'
import type { MascotMood } from '@/mascot/options'
import { AreaSelect } from './AreaSelect'
import { BoardCard } from './BoardCard'
import { Panel, PANEL_WIDTH, type Listen, type Turn } from './Panel'
import { Pointer } from './Pointer'
import { ScreenMarks } from './ScreenMarks'

const CARD = { w: 540, h: 400 }
/** A 3D model needs room to turn and read its labels. */
const CARD_3D = { w: 760, h: 560 }

interface Shot {
  blob: Blob
  url: string
  display: BuddyInvoke['display']
}

/** A screenshot (or the part picked) ready for the AI: its clean sheet and its gridded copy. */
interface Prepared {
  key: string
  sheet: LessonSheet
  file: string
}

const newId = (): string => `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

/**
 * The screen helper, drawn in Atlas's see-through window over the student's screen. It shows the
 * side panel, flies the mascot pointer to what it is talking about, draws marks on the real
 * screen and floats a board card for working and 3D models, all while the voice explains.
 */
export function BuddyApp() {
  const { meta } = useAppState()
  const features = useFeatures()
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight })
  const [open, setOpen] = useState(false)
  const [shot, setShot] = useState<Shot | null>(null)
  const [needsPermission, setNeedsPermission] = useState(false)
  const [area, setArea] = useState<Rect | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [lessons, setLessons] = useState<Record<string, Lesson>>({})
  const [active, setActive] = useState<string | null>(null)
  const [playKey, setPlayKey] = useState(0)
  const [scene, setScene] = useState(0)
  const [cardHidden, setCardHidden] = useState(false)
  const [listen, setListen] = useState<Listen>({ state: 'idle' })
  const [focusTick, setFocusTick] = useState(0)
  const [cursor, setCursor] = useState({ x: size.width / 2, y: size.height / 2 })
  const prepared = useRef<Prepared | null>(null)
  const listening = useRef<Listening | null>(null)
  const sheetFor = useRef<Record<string, LessonSheet>>({})
  const providers = useRef<Record<string, string | null>>({})
  const asking = useRef<string | null>(null)

  useEffect(() => {
    const onResize = (): void => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Where the screenshot sits in this window: the whole screen, or the part that was picked.
  const shotArea: Rect = area ?? { x: 0, y: 0, w: size.width, h: size.height }

  /* ---------- the lesson stream ---------- */

  const onDone = useCallback((lesson: Lesson, _text: string, provider: string | null) => {
    const id = asking.current
    if (!id) return
    providers.current[id] = provider
    setLessons((all) => ({ ...all, [id]: lesson }))
    setTurns((all) =>
      all.map((t) =>
        t.id === id
          ? {
              ...t,
              status: t.status === 'thinking' ? 'playing' : t.status,
              answer: lesson.answer ?? '',
              spoken: lesson.scenes.map((s) => s.say).filter(Boolean),
              followUps: lesson.followUps ?? [],
            }
          : t,
      ),
    )
  }, [])
  const stream = useLessonStream(onDone)
  const streaming = stream.state.status === 'writing'
  const streamLesson = stream.state.status === 'idle' ? null : (stream.state.lesson ?? null)

  // Keep the turn being answered in step with the stream as it arrives.
  useEffect(() => {
    const id = asking.current
    if (!id) return
    if (stream.state.status === 'error') {
      const message = stream.state.message
      asking.current = null
      setTurns((all) =>
        all.map((t) => (t.id === id ? { ...t, status: 'error', error: message } : t)),
      )
      return
    }
    if (!streamLesson) return
    setLessons((all) => ({ ...all, [id]: streamLesson }))
    setTurns((all) =>
      all.map((t) =>
        t.id === id
          ? {
              ...t,
              status: streaming ? (streamLesson.scenes.length ? 'playing' : 'thinking') : t.status,
              answer: streamLesson.answer ?? t.answer,
              spoken: streamLesson.scenes.map((s) => s.say).filter(Boolean),
            }
          : t,
      ),
    )
  }, [stream.state, streamLesson, streaming])

  const lesson = active ? (lessons[active] ?? null) : null
  const live = streaming && active === asking.current
  const board = useMemo(() => (lesson ? boardLesson(lesson) : null), [lesson])

  /* ---------- what is on the screen now ---------- */

  const current = lesson?.scenes[Math.min(scene, (lesson?.scenes.length ?? 1) - 1)] ?? null
  const marks = useMemo(() => {
    if (!lesson) return []
    let out: ReturnType<typeof screenMarks> = []
    for (const s of lesson.scenes.slice(0, scene + 1)) {
      if (s.clear) out = []
      out = [...out, ...screenMarks(s)]
    }
    return out
  }, [lesson, scene])
  const point = useMemo(() => {
    if (!lesson) return null
    for (let i = Math.min(scene, lesson.scenes.length - 1); i >= 0; i--) {
      const p = lesson.scenes[i]?.point
      if (p)
        return {
          at: toScreen(p, shotArea),
          label: i === scene ? (lesson.scenes[i]?.pointLabel ?? '') : '',
        }
    }
    return null
    // shotArea is derived from area and size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson, scene, area, size])
  const showBoard = !!lesson && !cardHidden && lesson.scenes.slice(0, scene + 1).some(hasBoard)
  // The card is placed when it first appears in an answer, clear of everything the tutor marks
  // or points at in the scenes written so far, then stays put (it can be dragged).
  const [cardAt, setCardAt] = useState({ x: 24, y: 52 })
  const card = useMemo(() => {
    const want = lesson?.scenes.some((s) => s.model) ? CARD_3D : CARD
    return {
      w: Math.min(want.w, size.width - PANEL_WIDTH - 72),
      h: Math.min(want.h, size.height - 80),
    }
  }, [lesson, size])
  const placedFor = useRef<string | null>(null)
  useEffect(() => {
    const key = `${active}-${playKey}`
    if (!showBoard || !lesson || placedFor.current === key) return
    placedFor.current = key
    const avoid: Rect[] = []
    for (const s of lesson.scenes) {
      for (const m of screenMarks(s)) avoid.push(rectToScreen(m.at, shotArea))
      if (s.point) {
        const p = toScreen(s.point, shotArea)
        avoid.push({ x: p.x - 40, y: p.y - 30, w: 260, h: 90 })
      }
    }
    setCardAt(placeCard(card, size, avoid, PANEL_WIDTH + 24))
    // shotArea is derived from area and size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showBoard, lesson, active, playKey, size, area, card])

  /* ---------- screenshots ---------- */

  const takeShot = useCallback((bytes: Uint8Array | null, display: BuddyInvoke['display']) => {
    prepared.current = null
    setArea(null)
    setShot((old) => {
      if (old) URL.revokeObjectURL(old.url)
      if (!bytes) return null
      const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength))
      copy.set(bytes)
      const blob = new Blob([copy], { type: 'image/jpeg' })
      return { blob, url: URL.createObjectURL(blob), display }
    })
    setNeedsPermission(!bytes)
  }, [])

  /** The screenshot, cropped to the picked part, as a sheet and a gridded file for the AI. */
  const prepare = useCallback(async (): Promise<Prepared | null> => {
    if (!shot) return null
    const key = `${shot.url}|${area ? `${area.x},${area.y},${area.w},${area.h}` : 'all'}`
    if (prepared.current?.key === key) return prepared.current
    let blob = shot.blob
    if (area) {
      const bitmap = await createImageBitmap(shot.blob)
      // The picture's own pixels per window point (the capture may not be exactly bounds × scale).
      const k = bitmap.width / shot.display.bounds.width
      const crop = cropInPixels(area, { ...shot.display, scale: k })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, crop.w)
      canvas.height = Math.max(1, crop.h)
      canvas
        .getContext('2d')
        ?.drawImage(bitmap, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h)
      blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('crop failed'))),
          'image/jpeg',
          0.9,
        ),
      )
    }
    const [page] = await prepareSheets([{ kind: 'image', blob }])
    if (!page) return null
    const file = await call('files:stashBytes', {
      bytes: page.gridded,
      name: `screen-${Date.now()}.jpg`,
    })
    prepared.current = { key, sheet: page.sheet, file }
    return prepared.current
  }, [shot, area])

  /* ---------- asking ---------- */

  const stopListening = useCallback(() => listening.current?.stop(), [])

  const ask = useCallback(
    async (question: string, _action?: BuddyAction): Promise<void> => {
      if (!question.trim() || asking.current) return
      const id = newId()
      setTurns((all) => [
        ...all,
        {
          id,
          question,
          status: 'thinking',
          answer: '',
          spoken: [],
          followUps: [],
          error: null,
          savedId: null,
          sharedId: null,
        },
      ])
      setActive(id)
      setScene(0)
      setCardHidden(false)
      setPlayKey((k) => k + 1)
      asking.current = id
      try {
        const page = await prepare()
        if (!page) throw new Error('Atlas could not see your screen. Press Retake and try again.')
        sheetFor.current[id] = page.sheet
        // Earlier answers in this conversation, so a follow-up makes sense.
        const before = turns
          .filter((t) => t.status === 'done' || t.status === 'playing')
          .slice(-3)
          .map((t) => `Q: ${t.question}\nA: ${(t.answer || t.spoken.join(' ')).slice(0, 1200)}`)
          .join('\n\n')
        const prompt = before
          ? `${question}\n\n(Earlier in this conversation about the same screen:\n${before})`
          : question
        await stream.start(
          {
            prompt,
            subjectId: null,
            subject: null,
            level: null,
            style: 'clear',
            exam: false,
            files: [page.file],
            sourceIds: [],
            questionIds: [],
            followUp: null,
            models3d: features.models3d,
            checks: false,
            sheetPages: 1,
            screen: true,
          },
          null,
        )
      } catch (error) {
        asking.current = null
        setTurns((all) =>
          all.map((t) => (t.id === id ? { ...t, status: 'error', error: errorMessage(error) } : t)),
        )
      }
    },
    [prepare, stream, turns, features.models3d],
  )

  // The answer finished being written: let the next question in.
  useEffect(() => {
    if (stream.state.status === 'done' && asking.current) asking.current = null
  }, [stream.state.status])

  const startListening = useCallback(async (): Promise<void> => {
    if (listening.current) return
    try {
      const session = await listenMic({
        autoStop: true,
        silenceMs: 1200,
        maxMs: 45_000,
        onLevel: (level) => setListen({ state: 'listening', level }),
      })
      listening.current = session
      setListen({ state: 'listening', level: 0 })
      const pcm = await session.done
      listening.current = null
      setListen({ state: 'hearing' })
      const text = await transcribe(pcm)
      setListen({ state: 'idle' })
      if (text) void ask(text)
    } catch (error) {
      listening.current = null
      setListen({ state: 'idle' })
      const id = newId()
      setTurns((all) => [
        ...all,
        {
          id,
          question: 'Ask out loud',
          status: 'error',
          answer: '',
          spoken: [],
          followUps: [],
          error: /denied|NotAllowed/i.test(String(error))
            ? 'I need the microphone. Allow Atlas in System Settings → Privacy & Security → Microphone.'
            : errorMessage(error),
          savedId: null,
          sharedId: null,
        },
      ])
    }
  }, [ask])

  /* ---------- opening and closing ---------- */

  const close = useCallback(() => {
    listening.current?.stop()
    stream.cancel()
    asking.current = null
    setOpen(false)
    setSelecting(false)
    setActive(null)
    void call('buddy:interactive', { on: false })
    void call('buddy:hide')
  }, [stream])

  const pending = useRef<BuddyInvoke | null>(null)
  const onInvoked = useCallback(
    (invoke: BuddyInvoke) => {
      const fresh = !open
      if (fresh) {
        setTurns([])
        setLessons({})
        setActive(null)
        stream.reset()
      }
      takeShot(invoke.shot, invoke.display)
      setCursor(invoke.cursor)
      setOpen(true)
      setSelecting(invoke.mode === 'select' && !!invoke.shot)
      if (invoke.mode === 'ask' || invoke.mode === 'open') setFocusTick((n) => n + 1)
      if (invoke.mode === 'voice' && invoke.shot) void startListening()
      if (invoke.mode === 'explain' && invoke.shot) pending.current = invoke
    },
    [open, stream, takeShot, startListening],
  )
  // "Explain my screen" asks as soon as the new screenshot is in place.
  useEffect(() => {
    if (!pending.current || !shot) return
    pending.current = null
    void ask('Explain what I am looking at, simply, and point at the important parts.')
  }, [shot, ask])

  useEffect(() => subscribe('buddy:invoked', onInvoked), [onInvoked])
  useEffect(
    () =>
      subscribe('buddy:escape', () => {
        if (selecting) setSelecting(false)
        else close()
      }),
    [selecting, close],
  )
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      if (selecting) setSelecting(false)
      else close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selecting, close])

  // Clicks pass through to the app underneath except over the helper's own panel and card.
  const interactive = useRef(false)
  useEffect(() => {
    const setHit = (on: boolean): void => {
      if (interactive.current === on) return
      interactive.current = on
      void call('buddy:interactive', { on })
    }
    if (selecting) {
      setHit(true)
      return
    }
    const onMove = (e: MouseEvent): void => {
      const el = document.elementFromPoint(e.clientX, e.clientY)
      setHit(!!el?.closest('[data-buddy-hit]'))
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [selecting, open])

  const retake = useCallback(async () => {
    const { shot: bytes, permission } = await call('buddy:capture')
    if (shot || bytes)
      takeShot(
        bytes,
        shot?.display ?? {
          id: 0,
          bounds: { x: 0, y: 0, width: size.width, height: size.height },
          scale: window.devicePixelRatio,
        },
      )
    if (!bytes && permission !== 'granted') setNeedsPermission(true)
  }, [shot, size, takeShot])

  /* ---------- after an answer ---------- */

  const save = useCallback(
    async (id: string): Promise<string | null> => {
      const turn = turns.find((t) => t.id === id)
      const done = lessons[id]
      const sheet = sheetFor.current[id]
      if (!turn || !done) return null
      const row = await db.create('lessons', {
        subjectId: null,
        title: done.title.slice(0, 300) || 'Screen helper',
        prompt: turn.question.slice(0, 20_000),
        lesson: (sheet ? savedLesson(done, sheet) : done) as unknown as Record<string, unknown>,
        level: null,
        attachments: [],
        provider: providers.current[id] ?? null,
      })
      setTurns((all) => all.map((t) => (t.id === id ? { ...t, savedId: row.id } : t)))
      return row.id
    },
    [turns, lessons],
  )

  const share = useCallback(
    async (id: string) => {
      const turn = turns.find((t) => t.id === id)
      const done = lessons[id]
      if (!turn || !done) return
      try {
        // Shared without the screenshot: only what the tutor said and drew on its board.
        const clean = boardLesson(done)
        const row = await db.create('lessons', {
          subjectId: null,
          title: clean.title.slice(0, 300) || 'Screen helper',
          prompt: turn.question.slice(0, 20_000),
          lesson: clean as unknown as Record<string, unknown>,
          level: null,
          attachments: [],
          provider: providers.current[id] ?? null,
        })
        const shared = await shareLesson({
          lessonId: row.id,
          lesson: clean,
          prompt: turn.question,
          subject: null,
          level: null,
        })
        setTurns((all) =>
          all.map((t) =>
            t.id === id
              ? shared
                ? { ...t, sharedId: shared }
                : { ...t, error: 'Sign in to the Shared library in Atlas first, then try again.' }
              : t,
          ),
        )
      } catch (error) {
        setTurns((all) => all.map((t) => (t.id === id ? { ...t, error: errorMessage(error) } : t)))
      }
    },
    [turns, lessons],
  )

  const ended = useCallback(() => {
    setTurns((all) =>
      all.map((t) => (t.id === active && t.status === 'playing' ? { ...t, status: 'done' } : t)),
    )
  }, [active])

  /* ---------- drawing ---------- */

  const status =
    listen.state === 'listening'
      ? 'Listening…'
      : listen.state === 'hearing'
        ? 'Working out what you said…'
        : turns.some((t) => t.status === 'thinking')
          ? 'Thinking about your screen…'
          : current && turns.find((t) => t.id === active)?.status === 'playing'
            ? current.title || 'Explaining'
            : needsPermission
              ? 'I need permission to see your screen'
              : 'Ask me anything about your screen'
  const mood: MascotMood =
    listen.state !== 'idle' || turns.some((t) => t.status === 'thinking')
      ? 'thinking'
      : turns[turns.length - 1]?.status === 'error'
        ? 'concerned'
        : 'happy'
  const talking = !!current && turns.find((t) => t.id === active)?.status === 'playing'

  if (!open) return null

  return (
    <div className="fixed inset-0 overflow-hidden">
      {area && !selecting ? (
        <div
          className="pointer-events-none fixed rounded-[10px] border-2 border-dashed border-white/80 shadow-[0_0_0_1px_rgba(0,0,0,0.25)]"
          style={{ left: area.x - 2, top: area.y - 2, width: area.w + 4, height: area.h + 4 }}
          aria-hidden
        />
      ) : null}

      {lesson && active ? (
        <ScreenMarks marks={marks} area={shotArea} size={{ w: size.width, h: size.height }} />
      ) : null}

      {board && active ? (
        <BoardCard
          at={cardAt}
          size={card}
          shown={showBoard}
          title={board.title || 'Board'}
          onClose={() => setCardHidden(true)}
        >
          <Player
            key={`${active}-${playKey}`}
            lesson={board}
            live={live}
            onScene={setScene}
            onEnded={ended}
            tutor={false}
            models3d={features.models3d}
          />
        </BoardCard>
      ) : null}

      <Pointer
        target={point?.at ?? cursor}
        label={point?.label ?? ''}
        mood={mood}
        talking={talking}
      />

      <AnimatePresence>
        {!selecting ? (
          <Panel
            signedIn={!!meta}
            shotUrl={shot?.url ?? null}
            area={area ? 'area' : 'screen'}
            needsPermission={needsPermission}
            turns={turns}
            active={active}
            listen={listen}
            mood={mood}
            status={status}
            draftFocus={focusTick}
            onAsk={(text, action) => void ask(text, action)}
            onListen={() => void startListening()}
            onStopListening={stopListening}
            onRetake={() => void retake()}
            onSelect={() => setSelecting(true)}
            onWholeScreen={() => {
              prepared.current = null
              setArea(null)
            }}
            onPermission={() => void call('buddy:openPermission')}
            onReplay={(id) => {
              setActive(id)
              setScene(0)
              setCardHidden(false)
              setPlayKey((k) => k + 1)
              setTurns((all) => all.map((t) => (t.id === id ? { ...t, status: 'playing' } : t)))
            }}
            onStop={() => {
              setTurns((all) =>
                all.map((t) =>
                  t.id === active && t.status === 'playing' ? { ...t, status: 'done' } : t,
                ),
              )
              setActive(null)
            }}
            onCopy={(text) => void call('buddy:copy', { text })}
            onSave={(id) => void save(id).catch(() => undefined)}
            onShare={(id) => void share(id)}
            onOpenAtlas={(hash) => void call('buddy:openMain', { hash: hash ?? '' })}
            onClose={close}
          />
        ) : null}
      </AnimatePresence>

      {selecting ? (
        <AreaSelect
          size={size}
          onPick={(picked) => {
            prepared.current = null
            setArea(picked)
            setSelecting(false)
            setFocusTick((n) => n + 1)
            void call('buddy:focus')
          }}
          onCancel={() => setSelecting(false)}
        />
      ) : null}
    </div>
  )
}
