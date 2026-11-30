import { AnimatePresence, useMotionValue } from 'framer-motion'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  boardLesson,
  cropInPixels,
  guidePrompt,
  MAX_GUIDE_STEPS,
  type BusyMap,
  savedLesson,
  screenChange,
  STEP_CHANGE,
  type BuddyAction,
  type BuddyInvoke,
  type Rect,
} from '@shared/buddy'
import type { Lesson, LessonSheet } from '@shared/lesson'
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
import { warmVoices } from './narrator'
import { GUIDE_PREFIX, Panel, PANEL_WIDTH, type Listen, type Turn } from './Panel'
import { Pointer } from './Pointer'
import { ScreenShow } from './ScreenShow'

const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms))

/** Which parts of the screenshot are busy (text, pictures) and which are empty, in a coarse grid. */
async function busyMap(blob: Blob): Promise<BusyMap | null> {
  try {
    const cols = 48
    const rows = 30
    const bitmap = await createImageBitmap(blob, { resizeWidth: cols * 4, resizeHeight: rows * 4 })
    const canvas = new OffscreenCanvas(cols * 4, rows * 4)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0)
    const { data, width } = ctx.getImageData(0, 0, cols * 4, rows * 4)
    const lum = (x: number, y: number): number => {
      const i = (y * width + x) * 4
      return ((data[i] ?? 0) * 3 + (data[i + 1] ?? 0) * 6 + (data[i + 2] ?? 0)) / 10
    }
    const cells = new Float32Array(cols * rows)
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        // Edges inside the cell: text and pictures have many, empty background has none.
        let edge = 0
        for (let y = r * 4; y < r * 4 + 4; y++)
          for (let x = c * 4; x < c * 4 + 3; x++) edge += Math.abs(lum(x, y) - lum(x + 1, y))
        cells[r * cols + c] = Math.min(1, edge / 180)
      }
    return { cols, rows, cells }
  } catch {
    return null
  }
}

/** A tiny greyscale picture of a screenshot, for noticing that the screen changed. */
async function signature(bytes: Uint8Array): Promise<Uint8ClampedArray | null> {
  try {
    const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength))
    copy.set(bytes)
    const bitmap = await createImageBitmap(new Blob([copy], { type: 'image/jpeg' }), {
      resizeWidth: 120,
      resizeHeight: 75,
      resizeQuality: 'low',
    })
    const canvas = new OffscreenCanvas(120, 75)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0)
    const rgba = ctx.getImageData(0, 0, 120, 75).data
    const grey = new Uint8ClampedArray(120 * 75)
    for (let i = 0; i < grey.length; i++)
      grey[i] = ((rgba[i * 4] ?? 0) * 3 + (rgba[i * 4 + 1] ?? 0) * 6 + (rgba[i * 4 + 2] ?? 0)) / 10
    return grey
  } catch {
    return null
  }
}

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
  const [, setScene] = useState(0)
  const [caption, setCaption] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [watching, setWatching] = useState(false)
  const [busy, setBusy] = useState<BusyMap | null>(null)
  const dragX = useMotionValue(0)
  const dragY = useMotionValue(0)
  const [listen, setListen] = useState<Listen>({ state: 'idle' })
  const [focusTick, setFocusTick] = useState(0)
  const [cursor, setCursor] = useState({ x: size.width / 2, y: size.height / 2 })
  const prepared = useRef<Prepared | null>(null)
  const listening = useRef<Listening | null>(null)
  const sheetFor = useRef<Record<string, LessonSheet>>({})
  const providers = useRef<Record<string, string | null>>({})
  const asking = useRef<string | null>(null)
  /** "Show me where to click": the goal and the steps done so far. */
  const guide = useRef<{ goal: string; steps: string[] } | null>(null)
  const pendingAsk = useRef<string | null>(null)

  const [voiceOn, setVoiceOn] = useState(true)
  const [voiceId, setVoiceId] = useState('af_heart')
  const [kokoro, setKokoro] = useState(false)
  /** Quick answers (fast model, short) or in depth. */
  const [depth, setDepthState] = useState<'quick' | 'deep'>('deep')
  const setDepth = useCallback((next: 'quick' | 'deep') => {
    setDepthState(next)
    void call('settings:set', { key: 'helper.depth', value: next }).catch(() => undefined)
  }, [])
  useEffect(() => {
    warmVoices()
  }, [])
  // Settings can change in the main window while this one stays open, so read them each time.
  useEffect(() => {
    if (!open) return
    void call('voice:status')
      .then((s) => setKokoro(s === 'ready'))
      .catch(() => setKokoro(false))
    void call('settings:get', { key: 'whiteboard.voice' })
      .then((v) => setVoiceOn(v !== false))
      .catch(() => undefined)
    void call('settings:get', { key: 'whiteboard.voiceId' })
      .then((v) => typeof v === 'string' && setVoiceId(v))
      .catch(() => undefined)
    void call('settings:get', { key: 'helper.depth' })
      .then((v) => (v === 'quick' || v === 'deep') && setDepthState(v))
      .catch(() => undefined)
  }, [open])
  const voice = useMemo(() => ({ on: voiceOn, kokoro, voiceId }), [voiceOn, kokoro, voiceId])

  useEffect(() => {
    const onResize = (): void => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Where the screenshot sits in this window: the whole screen, or the part that was picked.
  const shotArea: Rect = useMemo(
    () => area ?? { x: 0, y: 0, w: size.width, h: size.height },
    [area, size],
  )

  /* ---------- the lesson stream ---------- */

  const onDone = useCallback((lesson: Lesson, _text: string, provider: string | null) => {
    const id = asking.current
    if (!id) return
    providers.current[id] = provider
    // A guided answer: remember the step so the next one can follow on from it.
    if (lesson.guide && !lesson.guide.done) {
      const last = lesson.scenes[lesson.scenes.length - 1]
      const step = (last?.pointLabel || last?.say || 'the step shown').slice(0, 200)
      const steps = [...(guide.current?.steps ?? []), step]
      guide.current = steps.length <= MAX_GUIDE_STEPS ? { goal: lesson.guide.goal, steps } : null
    } else guide.current = null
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

  // Where the screen is empty, so the paper goes there and not over their work.
  useEffect(() => {
    if (!shot) return
    let cancelled = false
    void busyMap(shot.blob).then((map) => {
      if (!cancelled) setBusy(map)
    })
    return () => {
      cancelled = true
    }
  }, [shot])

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
          guide: question.startsWith(GUIDE_PREFIX),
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
      setCaption('')
      setExpanded(false)
      setWatching(false)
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
            quick: depth === 'quick',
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
    [prepare, stream, turns, features.models3d, depth],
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
    guide.current = null
    setWatching(false)
    setOpen(false)
    setSelecting(false)
    setActive(null)
    void call('buddy:interactive', { on: false })
    void call('buddy:hide')
  }, [stream])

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
      if (invoke.mode === 'explain' && invoke.shot)
        pendingAsk.current =
          'Explain what I am looking at, simply, and point at the important parts.'
    },
    [open, stream, takeShot, startListening],
  )
  // "Explain my screen", and each guided next step, ask as soon as the new screenshot is in place.
  useEffect(() => {
    if (!pendingAsk.current || !shot) return
    const question = pendingAsk.current
    pendingAsk.current = null
    void ask(question)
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
      setHit(!!el?.closest('[data-buddy-hit]') || document.body.dataset.dragging === '1')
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
    // Atlas showed where to click: wait for the student to do it.
    const done = active ? lessons[active] : null
    if (done?.guide && !done.guide.done && guide.current && done.scenes.at(-1)?.click)
      setWatching(true)
  }, [active, lessons])

  /** The student did the step (or said so): look again and ask for the next one. */
  const nextStep = useCallback(
    (bytes: Uint8Array | null) => {
      const g = guide.current
      setWatching(false)
      if (!g || !shot) return
      pendingAsk.current = guidePrompt(GUIDE_PREFIX, g.goal, g.steps)
      takeShot(bytes, shot.display)
    },
    [shot, takeShot],
  )

  // While waiting, glance at the screen now and then; when it changes, the student did the step.
  useEffect(() => {
    if (!watching) return
    let stop = false
    void (async () => {
      let base: Uint8ClampedArray | null = null
      const started = Date.now()
      while (!stop && Date.now() - started < 5 * 60_000) {
        const { shot: bytes } = await call('buddy:capture').catch(() => ({ shot: null }))
        if (stop) return
        const sig = bytes ? await signature(bytes) : null
        if (sig && !base) base = sig
        else if (sig && base && screenChange(base, sig) > STEP_CHANGE) {
          // Let the page finish changing before looking properly.
          await sleep(900)
          if (stop) return
          const fresh = await call('buddy:capture').catch(() => ({ shot: null }))
          if (!stop) nextStep(fresh.shot ?? bytes)
          return
        }
        await sleep(700)
      }
      if (!stop) setWatching(false)
    })()
    return () => {
      stop = true
    }
  }, [watching, nextStep])

  const skipToNext = useCallback(async () => {
    const { shot: bytes } = await call('buddy:capture').catch(() => ({ shot: null }))
    nextStep(bytes)
  }, [nextStep])

  /* ---------- drawing ---------- */

  const status =
    listen.state === 'listening'
      ? 'Listening…'
      : listen.state === 'hearing'
        ? 'Working out what you said…'
        : turns.some((t) => t.status === 'thinking')
          ? 'Thinking about your screen…'
          : watching
            ? 'Waiting for you to click'
            : turns.find((t) => t.id === active)?.status === 'playing'
              ? lesson?.title || 'Explaining'
              : needsPermission
                ? 'I need permission to see your screen'
                : 'Ask me anything about your screen'
  const mood: MascotMood =
    listen.state !== 'idle' || turns.some((t) => t.status === 'thinking')
      ? 'thinking'
      : turns[turns.length - 1]?.status === 'error'
        ? 'concerned'
        : 'happy'
  const activeTurn = turns.find((t) => t.id === active)
  const performing = !!lesson && !!active && activeTurn?.status !== 'error'
  const collapsed = !expanded && (activeTurn?.status === 'playing' || watching)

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

      {performing && lesson ? (
        <ScreenShow
          key={`${active}-${playKey}`}
          lesson={lesson}
          live={live}
          area={shotArea}
          size={size}
          avoid={{ x: size.width - PANEL_WIDTH - 12, y: 12, w: PANEL_WIDTH, h: size.height - 24 }}
          voice={voice}
          busy={busy}
          start={cursor}
          mood={mood}
          onScene={setScene}
          onCaption={setCaption}
          onEnded={ended}
        />
      ) : (
        <Pointer target={cursor} label="" mood={mood} talking={false} />
      )}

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
              setExpanded(false)
              setWatching(false)
              setPlayKey((k) => k + 1)
              setTurns((all) => all.map((t) => (t.id === id ? { ...t, status: 'playing' } : t)))
            }}
            onStop={() => {
              setTurns((all) =>
                all.map((t) =>
                  t.id === active && t.status === 'playing' ? { ...t, status: 'done' } : t,
                ),
              )
              guide.current = null
              setWatching(false)
              setActive(null)
            }}
            onCopy={(text) => void call('buddy:copy', { text })}
            onSave={(id) => void save(id).catch(() => undefined)}
            onShare={(id) => void share(id)}
            onOpenAtlas={(hash) => void call('buddy:openMain', { hash: hash ?? '' })}
            onClose={close}
            collapsed={collapsed}
            caption={caption}
            watching={watching}
            onExpand={() => setExpanded(true)}
            onNext={() => void skipToNext()}
            depth={depth}
            onDepth={setDepth}
            dragX={dragX}
            dragY={dragY}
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
