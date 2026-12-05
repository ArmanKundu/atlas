import { AnimatePresence, motion, useMotionValue } from 'framer-motion'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  besidePaper,
  flightMs,
  flightPoint,
  placePaper,
  toScreen,
  type BusyMap,
  type Rect,
} from '@shared/buddy'
import type { Lesson, LessonColor, LessonModel } from '@shared/lesson'
import {
  INKS,
  markOp,
  opMs,
  opStart,
  paperOps,
  penAt,
  slicePath,
  usesPaper,
  type Box,
  type Op,
  type Pt,
  type Stroke,
} from '@shared/pen'
import { Model3D, type ModelCue } from '@/features/explainer/Model3D'
import { Buddy } from '@/mascot/Buddy'
import type { MascotMood } from '@/mascot/options'
import { prepare, speak, type Spoken } from './narrator'

type Segment =
  | { kind: 'move'; from: Pt; to: Pt; t0: number; ms: number }
  | { kind: 'draw'; op: Op; t0: number; ms: number }

interface Running {
  scene: number
  t0: number
  pace: number
  segments: Segment[]
  end: number
  /** Where the pen rests once the scene's drawing is done. */
  rest: Pt
}

export interface Voice {
  on: boolean
  kokoro: boolean
  voiceId: string
}

/**
 * Plays a screen-helper lesson straight onto the student's screen, the way a tutor would with a
 * pen: the pointer flies to each thing, draws marks over the real page, writes working and draws
 * diagrams on a sheet of paper laid over empty space, and builds 3D models in place, while the
 * voice explains. Everything is drawn on one transparent canvas, no window around it.
 */
export function ScreenShow({
  lesson,
  live,
  area,
  size,
  avoid,
  voice,
  busy,
  start,
  mood,
  onScene,
  onCaption,
  onEnded,
}: {
  lesson: Lesson
  live: boolean
  /** Where the screenshot sits on the screen (the whole screen, or the part picked). */
  area: Rect
  size: { width: number; height: number }
  /** The helper's own panel, kept clear. */
  avoid: Rect | null
  voice: Voice
  /** Which parts of the screen are empty, for placing the paper. */
  busy: BusyMap | null
  /** Where the pointer starts (the student's cursor). */
  start: Pt
  mood: MascotMood
  onScene?: (scene: number) => void
  onCaption?: (text: string) => void
  onEnded?: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const mathLayer = useRef<HTMLDivElement>(null)
  const penX = useMotionValue(start.x)
  const penY = useMotionValue(start.y)
  const mouth = useMotionValue(0)
  const [drawing, setDrawing] = useState(false)
  const [label, setLabel] = useState('')
  const [ring, setRing] = useState<Pt | null>(null)
  const [paperOn, setPaperOn] = useState(false)
  const [model, setModel] = useState<{ model: LessonModel; box: Box; scene: number } | null>(null)
  const [modelClock, setModelClock] = useState({ progress: 0, time: 0 })

  /* ---------- layout: where the paper goes, and every scene's pen work ---------- */

  // The paper is placed once, when the first scene that writes on it arrives, so it never jumps.
  const hasPaper = lesson.scenes.some(usesPaper)
  const paper: Box = useMemo(() => {
    const w = Math.min(640, Math.max(380, size.width * 0.36))
    const h = Math.min(size.height - 120, Math.max(360, size.height * 0.62))
    const keep = [
      ...lesson.scenes.flatMap((s) =>
        s.items.flatMap((i) => (i.t === 'mark' ? [pctRect(i.at, area)] : [])),
      ),
      ...lesson.scenes.flatMap((s) =>
        s.point
          ? [pctRect([s.point[0] - 4, s.point[1] - 3, s.point[0] + 10, s.point[1] + 4], area)]
          : [],
      ),
    ]
    // Atlas's own look at the screenshot decides; the AI's choice is the fallback.
    if (!busy && lesson.board) {
      const box = pctRect(lesson.board, area)
      if (box.w > 240 && box.h > 200) return box
    }
    const at = placePaper({ w, h }, size, busy, keep, avoid ? size.width - avoid.x : 0)
    return { x: at.x, y: at.y, w, h }
    // Not on the AI's board choice: that can still be arriving, and the paper must not move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPaper, area.x, area.y, area.w, area.h, size.width, size.height])

  const plan = useMemo(() => {
    const paperPlan = paperOps(lesson.scenes, paper)
    const ops = lesson.scenes.map((scene, i) => [
      ...scene.items.flatMap((item, k) =>
        item.t === 'mark' ? [markOp(item, area, size, `${i}-m${k}`)] : [],
      ),
      ...(paperPlan.ops[i] ?? []),
    ])
    return { ops, wipes: paperPlan.wipes, firstPaper: lesson.scenes.findIndex(usesPaper) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.scenes, paper, area.x, area.y, area.w, area.h, size.width, size.height])

  /* ---------- live refs the clock reads ---------- */

  const lessonRef = useRef(lesson)
  const planRef = useRef(plan)
  const liveRef = useRef(live)
  const callbacks = useRef({ onScene, onCaption, onEnded })
  useEffect(() => {
    lessonRef.current = lesson
    planRef.current = plan
    liveRef.current = live
    callbacks.current = { onScene, onCaption, onEnded }
  })

  const running = useRef<Running | null>(null)
  /** Ops fully drawn and baked onto the still layer, oldest first. */
  const baked = useRef<Op[]>([])
  const bakeDirty = useRef(true)
  const still = useRef<HTMLCanvasElement | null>(null)
  const spokenRef = useRef<Spoken | null>(null)
  const durations = useRef<number[]>([])
  /** The same, for drawing: how long each scene's voice lasts once known. */
  const [sceneMs, setSceneMs] = useState<number[]>([])
  /** When the current model came in, for its build and its timeline. */
  const modelStart = useRef<{ at: number; scene: number } | null>(null)

  /* ---------- the scene runner ---------- */

  useEffect(() => {
    let cancelled = false
    const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms))
    let pen: Pt = { x: penX.get(), y: penY.get() }
    // The model lives from the scene that brings it in until a scene wipes the screen.
    let modelFrom = -1

    const run = async (): Promise<void> => {
      for (let i = 0; ; i++) {
        while (!lessonRef.current.scenes[i]) {
          if (!liveRef.current || cancelled) {
            if (!cancelled) callbacks.current.onEnded?.()
            return
          }
          await sleep(120)
        }
        if (cancelled) return
        const scene = lessonRef.current.scenes[i]
        if (!scene) return
        const ops = planRef.current.ops[i] ?? []
        if (planRef.current.wipes[i] || (i > 0 && scene.clear)) {
          baked.current = baked.current.filter(() => false)
          bakeDirty.current = true
          modelFrom = -1
          modelStart.current = null
          setModel(null)
        }
        callbacks.current.onScene?.(i)
        callbacks.current.onCaption?.(scene.say)
        setLabel('')
        setRing(null)
        if (
          i >= planRef.current.firstPaper &&
          planRef.current.firstPaper >= 0 &&
          ops.some((o) => o.layer === 'paper')
        )
          setPaperOn(true)
        if (scene.model) {
          modelFrom = i
          const asked = scene.modelAt ? pctRect(scene.modelAt, area) : defaultModelBox(size, avoid)
          // The model never covers the written card: it moves into the free space beside it.
          const box =
            planRef.current.firstPaper >= 0 ? besidePaper(asked, paper, area, avoid) : asked
          modelStart.current = { at: performance.now(), scene: i }
          setModel({ model: scene.model, box, scene: i })
        }

        // The voice sets the pace: the pen keeps up with what is being said.
        const spoken = await speak(scene.say, voice)
        if (cancelled) {
          spoken.stop()
          return
        }
        spokenRef.current = spoken
        durations.current[i] = spoken.ms
        setSceneMs((old) => {
          const next = [...old]
          next[i] = spoken.ms
          return next
        })
        const next = lessonRef.current.scenes[i + 1]
        if (next) void prepare(next.say, voice.on && voice.kokoro, voice.voiceId)

        const target = scene.point ? toScreen(scene.point, area) : null
        let draw = 0
        let at = pen
        for (const op of ops) {
          const s = opStart(op)
          if (s) draw += moveMs(at, s)
          draw += opMs(op)
          at = op.strokes.at(-1)?.pts.at(-1) ?? s ?? at
        }
        const budget = Math.max(800, spoken.ms * 0.86 - (target ? 600 : 0))
        const pace = Math.min(3.2, Math.max(1, draw / budget))
        const segments: Segment[] = []
        let t = 0
        at = pen
        for (const op of ops) {
          const s = opStart(op)
          if (s) {
            const ms = moveMs(at, s) / Math.sqrt(pace)
            segments.push({ kind: 'move', from: at, to: s, t0: t, ms })
            t += ms
          }
          const ms = opMs(op, pace)
          segments.push({ kind: 'draw', op, t0: t, ms })
          t += ms
          at = op.math
            ? { x: op.math.box.x + op.math.box.w * 0.75, y: op.math.box.y + op.math.box.h * 0.55 }
            : (op.strokes.at(-1)?.pts.at(-1) ?? at)
        }
        if (target) {
          const ms = flightMs(Math.hypot(target.x - at.x, target.y - at.y))
          segments.push({ kind: 'move', from: at, to: target, t0: t, ms })
          t += ms
          at = target
        }
        running.current = { scene: i, t0: performance.now(), pace, segments, end: t, rest: at }
        const drawn = sleep(t)
        await Promise.all([drawn, spoken.done])
        if (cancelled) return
        // Bake this scene's ops so the clock only draws what is moving.
        baked.current = [...baked.current, ...ops]
        bakeDirty.current = true
        running.current = { scene: i, t0: performance.now(), pace, segments: [], end: 0, rest: at }
        pen = at
        if (modelFrom < 0) setModel(null)
      }
    }
    void run()
    return () => {
      cancelled = true
      spokenRef.current?.stop()
      window.speechSynthesis?.cancel()
    }
    // Runs once per lesson start; the lesson itself is read through refs as it streams in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ---------- the clock: pen, partial strokes, maths and the model ---------- */

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const dpr = window.devicePixelRatio || 1
    el.width = Math.round(size.width * dpr)
    el.height = Math.round(size.height * dpr)
    const ctx = el.getContext('2d')
    if (!ctx) return
    const stillCanvas = document.createElement('canvas')
    stillCanvas.width = el.width
    stillCanvas.height = el.height
    still.current = stillCanvas
    bakeDirty.current = true
    let frame = 0
    let lastModelTick = 0
    let wasDrawing = false
    let lastLabel = ''
    let lastRing: Pt | null = null

    const tick = (now: number): void => {
      frame = requestAnimationFrame(tick)
      const sctx = stillCanvas.getContext('2d')
      if (bakeDirty.current && sctx) {
        sctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        sctx.clearRect(0, 0, size.width, size.height)
        for (const op of baked.current) drawOp(sctx, op, null)
        syncMath(mathLayer.current, baked.current, null)
        bakeDirty.current = false
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, el.width, el.height)
      ctx.drawImage(stillCanvas, 0, 0)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const run = running.current
      let pen: Pt | null = null
      let isDrawing = false
      if (run) {
        const t = now - run.t0
        const live: { op: Op; ms: number }[] = []
        for (const seg of run.segments) {
          if (t < seg.t0) break
          const local = t - seg.t0
          if (seg.kind === 'move') {
            if (local < seg.ms) {
              const k = ease(local / seg.ms)
              pen =
                seg.ms > 260
                  ? flightPoint(seg.from, seg.to, k)
                  : {
                      x: seg.from.x + (seg.to.x - seg.from.x) * k,
                      y: seg.from.y + (seg.to.y - seg.from.y) * k,
                    }
            } else pen = seg.to
          } else {
            live.push({ op: seg.op, ms: Math.min(local, seg.ms) })
            if (local < seg.ms) {
              const at = penAt(seg.op, local, run.pace)
              if (at.pen) pen = at.pen
              isDrawing = true
            }
          }
        }
        if (t >= run.end || run.segments.length === 0) pen = run.rest
        for (const { op, ms } of live) drawOp(ctx, op, { ms, pace: run.pace })
        syncMath(
          mathLayer.current,
          live.map((l) => l.op),
          live,
          run.pace,
        )

        const scene = lessonRef.current.scenes[run.scene]
        const resting = t >= run.end
        const nextLabel = resting && scene?.point ? (scene.pointLabel ?? '') : ''
        if (nextLabel !== lastLabel) {
          lastLabel = nextLabel
          setLabel(nextLabel)
        }
        const wantRing = resting && scene?.click && scene.point ? toScreen(scene.point, area) : null
        if (
          (wantRing?.x ?? -1) !== (lastRing?.x ?? -1) ||
          (wantRing?.y ?? -1) !== (lastRing?.y ?? -1)
        ) {
          lastRing = wantRing
          setRing(wantRing)
        }
      }
      if (pen) {
        penX.set(pen.x)
        penY.set(pen.y)
      }
      if (isDrawing !== wasDrawing) {
        wasDrawing = isDrawing
        setDrawing(isDrawing)
      }
      const level = spokenRef.current?.level() ?? 0
      mouth.set(mouth.get() * 0.4 + level * 0.6)

      // The model's clock, a little slower than the screen's.
      const m = modelStart.current
      if (m && now - lastModelTick > 33) {
        lastModelTick = now
        const t = (now - m.at) / 1000
        const len = (durations.current[m.scene] ?? 6000) / 1000
        setModelClock({ progress: Math.min(1, t / Math.max(0.5, len * 0.7)), time: t })
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // Restart only when the screen itself changes size or place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height, area.x, area.y, area.w, area.h, penX, penY, mouth])

  const cues: ModelCue[] = useMemo(() => {
    if (!model) return []
    const out: ModelCue[] = []
    let at = 0
    for (let i = model.scene; i < lesson.scenes.length; i++) {
      const s = lesson.scenes[i]
      if (!s || (i > model.scene && (s.model || s.clear))) break
      const len = (sceneMs[i] ?? 6000) / 1000
      out.push({ at, len, ...s.directions })
      at += len
    }
    return out
  }, [model, lesson.scenes, sceneMs])

  return (
    <div className="pointer-events-none fixed inset-0" aria-hidden>
      <AnimatePresence>
        {paperOn ? (
          <motion.div
            key="paper"
            className="fixed rounded-[14px] border border-black/5"
            style={{
              left: paper.x,
              top: paper.y,
              width: paper.w,
              height: paper.h,
              background: '#fbf8f0',
              boxShadow: '0 18px 50px -18px rgba(0,0,0,0.35), 0 2px 6px rgba(0,0,0,0.08)',
            }}
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.4 }}
          />
        ) : null}
      </AnimatePresence>

      {model ? (
        <motion.div
          key={`model-${model.scene}`}
          className="fixed"
          style={{ left: model.box.x, top: model.box.y, width: model.box.w, height: model.box.h }}
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', bounce: 0, duration: 0.6 }}
        >
          <div data-buddy-hit className="pointer-events-auto size-full">
            <Model3D
              model={model.model}
              progress={modelClock.progress}
              time={modelClock.time}
              cues={cues}
              colors={INKS as Record<LessonColor, string>}
              // Over the student's own desktop (light or dark), a mid grey shows on both.
              ink="#9aa4b2"
              still
              width={model.box.w}
              height={model.box.h}
            />
          </div>
        </motion.div>
      ) : null}

      <canvas
        ref={canvas}
        className="fixed inset-0"
        style={{ width: size.width, height: size.height }}
      />
      <div ref={mathLayer} className="fixed inset-0" />

      <AnimatePresence>
        {ring ? (
          <motion.div
            key={`${ring.x},${ring.y}`}
            className="fixed"
            style={{ left: ring.x, top: ring.y }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {[0, 0.6, 1.2].map((delay) => (
              <motion.span
                key={delay}
                className="absolute -top-6 -left-6 size-12 rounded-full border-[3px] border-[#2563eb]"
                initial={{ scale: 0.5, opacity: 0.9 }}
                animate={{ scale: 2.1, opacity: 0 }}
                transition={{ duration: 1.8, repeat: Infinity, delay, ease: 'easeOut' }}
              />
            ))}
            <span className="absolute -top-3 -left-3 size-6 rounded-full bg-[#2563eb]/25 ring-2 ring-[#2563eb]" />
          </motion.div>
        ) : null}
      </AnimatePresence>

      <motion.div className="fixed top-0 left-0 z-30" style={{ x: penX, y: penY }}>
        <svg
          width="20"
          height="20"
          viewBox="0 0 22 22"
          className="absolute -top-0.5 -left-0.5 drop-shadow"
        >
          <path
            d="M2 2 L19 9 L11 11 L9 19 Z"
            fill="#2563eb"
            stroke="white"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
        <motion.div
          className="absolute drop-shadow-[0_6px_14px_rgba(0,0,0,0.28)]"
          animate={
            drawing
              ? { left: 22, top: 20, scale: 0.62, opacity: 0.85 }
              : { left: 14, top: 14, scale: 1, opacity: 1 }
          }
          transition={{ type: 'spring', bounce: 0.2, duration: 0.35 }}
          style={{ transformOrigin: 'top left' }}
        >
          <Buddy size={42} mood={mood} mouth={mouth} />
        </motion.div>
        <AnimatePresence>
          {label && !drawing ? (
            <motion.div
              key={label}
              className="absolute rounded-full bg-[#2563eb] px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap text-white shadow-lg"
              style={{ left: 62, top: 22 }}
              initial={{ opacity: 0, x: -6, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.18 }}
            >
              {label}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}

/* ---------------------------------------------------------------- helpers */

function pctRect(at: readonly [number, number, number, number], area: Rect): Box {
  const a = toScreen([at[0], at[1]], area)
  const b = toScreen([at[2], at[3]], area)
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  }
}

function defaultModelBox(size: { width: number; height: number }, avoid: Rect | null): Box {
  const right = avoid ? avoid.x - 24 : size.width - 24
  const w = Math.min(820, right * 0.62)
  const h = Math.min(size.height * 0.7, w * 0.75)
  return { x: Math.max(24, (right - w) / 2), y: (size.height - h) / 2, w, h }
}

function moveMs(a: Pt, b: Pt): number {
  const d = Math.hypot(b.x - a.x, b.y - a.y)
  return d < 140 ? 60 + d * 0.6 : flightMs(d) * 0.75
}

const ease = (k: number): number => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)

function strokePath(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
  ctx.beginPath()
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
}

function paintStroke(ctx: CanvasRenderingContext2D, s: Stroke, pts: Pt[]): void {
  if (pts.length < 2) return
  ctx.lineCap = s.flat ? 'butt' : 'round'
  ctx.lineJoin = 'round'
  if (s.halo) {
    strokePath(ctx, pts)
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'
    ctx.lineWidth = s.width + 4
    ctx.globalAlpha = 1
    ctx.stroke()
  }
  strokePath(ctx, pts)
  ctx.strokeStyle = s.color
  ctx.lineWidth = s.width
  ctx.globalAlpha = s.alpha ?? 1
  if (s.alpha && s.alpha < 1) ctx.globalCompositeOperation = 'multiply'
  ctx.stroke()
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
}

/** Draws an op fully, or as far as the pen has got (`at`). */
function drawOp(
  ctx: CanvasRenderingContext2D,
  op: Op,
  at: { ms: number; pace: number } | null,
): void {
  if (op.math) return
  const state = at ? penAt(op, at.ms, at.pace) : null
  const total = at ? opMs(op, at.pace) : 0
  const finished = !state || !at || at.ms >= total
  for (const f of op.fills) {
    if (!f.first && !finished) continue
    if (f.pts.length < 3) continue
    ctx.save()
    if (f.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.22)'
      ctx.shadowBlur = 14
      ctx.shadowOffsetY = 5
    }
    strokePath(ctx, f.pts)
    ctx.closePath()
    ctx.globalAlpha = f.alpha
    ctx.fillStyle = f.color
    ctx.fill()
    ctx.restore()
  }
  op.strokes.forEach((s, i) => {
    if (finished || i < (state?.done ?? 0)) paintStroke(ctx, s, s.pts)
    else if (state && i === state.done && state.part > 0)
      paintStroke(ctx, s, slicePath(s.pts, state.part))
  })
}

/** Keeps the typeset maths in step: shown fully when done, wiped in under the pen while writing. */
function syncMath(
  layer: HTMLDivElement | null,
  ops: Op[],
  live: { op: Op; ms: number }[] | null,
  pace = 1,
): void {
  if (!layer) return
  const want = ops.filter((o) => o.math)
  if (!live) {
    // The still layer: replace everything.
    for (const el of [...layer.children]) if ((el as HTMLElement).dataset.still) el.remove()
  }
  for (const op of want) {
    const m = op.math
    if (!m) continue
    let el = layer.querySelector<HTMLElement>(`[data-op="${CSS.escape(op.id)}"]`)
    if (!el) {
      el = document.createElement('div')
      el.dataset.op = op.id
      el.style.position = 'fixed'
      el.style.left = `${m.box.x}px`
      el.style.top = `${m.box.y}px`
      el.style.maxWidth = `${m.box.w}px`
      el.style.color = m.color
      el.style.fontSize = `${m.size}px`
      el.style.whiteSpace = 'nowrap'
      el.style.overflow = 'hidden'
      try {
        el.innerHTML = katex.renderToString(m.tex, { throwOnError: false, displayMode: false })
      } catch {
        el.textContent = m.tex
      }
      layer.appendChild(el)
    }
    if (!live) {
      el.dataset.still = '1'
      el.style.clipPath = 'none'
    } else {
      const l = live.find((x) => x.op === op)
      const k = l ? penAt(op, l.ms, pace).mathK : 1
      el.style.clipPath = `inset(0 ${(1 - k) * 100}% 0 0)`
    }
  }
  if (!live) {
    // Remove maths no longer on screen (after a wipe).
    const ids = new Set(want.map((o) => o.id))
    for (const el of [...layer.children]) {
      const id = (el as HTMLElement).dataset.op
      if (id && !ids.has(id) && (el as HTMLElement).dataset.still) el.remove()
    }
  }
}
