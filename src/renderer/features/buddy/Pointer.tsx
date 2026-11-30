import { AnimatePresence, motion, useMotionValue } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { flightMs, flightPoint } from '@shared/buddy'
import { Buddy } from '@/mascot/Buddy'
import type { MascotMood } from '@/mascot/options'
import { voiceLevel } from '@/features/explainer/audio'

const SIZE = 44

/**
 * Atlas's mascot as a pointer over the student's screen. It flies along a curve to each thing
 * the tutor talks about (starting from wherever it is now, so a new target mid-flight bends the
 * path instead of jumping), tips its arrow at it, and its mouth moves with the voice.
 */
export function Pointer({
  target,
  label,
  mood,
  talking,
}: {
  target: { x: number; y: number }
  label: string
  mood: MascotMood
  talking: boolean
}) {
  const x = useMotionValue(target.x)
  const y = useMotionValue(target.y)
  const [flying, setFlying] = useState(false)
  const reduce = useRef(
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  const tx = target.x
  const ty = target.y
  useEffect(() => {
    const from = { x: x.get(), y: y.get() }
    const to = { x: tx, y: ty }
    const distance = Math.hypot(to.x - from.x, to.y - from.y)
    if (distance < 2 || reduce.current) {
      x.set(to.x)
      y.set(to.y)
      return
    }
    const ms = flightMs(distance)
    const began = performance.now()
    let frame = 0
    setFlying(true)
    const step = (now: number): void => {
      const k = Math.min(1, (now - began) / ms)
      // Ease in and out, like a hand reaching for something.
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2
      const p = flightPoint(from, to, e)
      x.set(p.x)
      y.set(p.y)
      if (k < 1) frame = requestAnimationFrame(step)
      else setFlying(false)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [tx, ty, x, y])

  // The mouth follows the narration's loudness.
  const mouth = useMotionValue(0)
  useEffect(() => {
    if (!talking) {
      mouth.set(0)
      return
    }
    let frame = 0
    const tick = (): void => {
      mouth.set(mouth.get() * 0.4 + voiceLevel() * 0.6)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [talking, mouth])

  return (
    <motion.div
      className="pointer-events-none fixed top-0 left-0 z-30"
      style={{ x, y }}
      aria-hidden
    >
      {/* The arrow tip is the exact point; the mascot rides just below and to the right. */}
      <svg width="22" height="22" viewBox="0 0 22 22" className="absolute -top-0.5 -left-0.5">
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
        style={{ left: 14, top: 14 }}
        animate={{ scale: flying ? 0.92 : 1, rotate: flying ? -6 : 0 }}
        transition={{ type: 'spring', bounce: 0.3, duration: 0.35 }}
      >
        <Buddy size={SIZE} mood={mood} mouth={mouth} />
      </motion.div>
      <AnimatePresence>
        {label && !flying ? (
          <motion.div
            key={label}
            className="absolute rounded-full bg-[#2563eb] px-2.5 py-1 text-[13px] font-semibold whitespace-nowrap text-white shadow-lg"
            style={{ left: SIZE + 20, top: 18 }}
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
  )
}
