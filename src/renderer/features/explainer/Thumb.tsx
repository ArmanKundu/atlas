import { useEffect, useState } from 'react'
import { parseLesson, speakingSeconds, type Lesson } from '@shared/lesson'
import { call } from '@/lib/ipc'
import { Stage } from './Stage'

const nextPaint = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

/** The moment a lesson's card shows: its first 3D model, or a well-filled board. */
function thumbScene(lesson: Lesson): number {
  const model = lesson.scenes.findIndex((s) => s.model)
  if (model >= 0) return Math.min(lesson.scenes.length - 1, model + 1)
  return Math.min(lesson.scenes.length - 1, Math.floor(lesson.scenes.length * 0.6))
}

/** Runs in a hidden window: draws one moment of a lesson so Atlas can keep it as a picture. */
export function Thumb() {
  const [lesson, setLesson] = useState<Lesson | null>(null)
  useEffect(() => {
    void call('explainer:thumbLesson').then((json) => setLesson(parseLesson(json)))
  }, [])
  useEffect(() => {
    if (!lesson) return
    let alive = true
    // Give a 3D model a moment to build and settle before the picture is taken.
    void nextPaint()
      .then(
        () =>
          new Promise<void>((r) => setTimeout(r, lesson.scenes.some((s) => s.model) ? 900 : 250)),
      )
      .then(nextPaint)
      .then(() => (alive ? call('explainer:thumbDrawn') : undefined))
    return () => {
      alive = false
    }
  }, [lesson])
  if (!lesson) return null
  const seconds = lesson.scenes.map((s) => speakingSeconds(s.say))
  const scene = thumbScene(lesson)
  return (
    <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', background: '#000' }}>
      <Stage lesson={lesson} scene={scene} t={seconds[scene] ?? 6} seconds={seconds} still />
    </div>
  )
}
