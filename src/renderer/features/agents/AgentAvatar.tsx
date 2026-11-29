import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { character, type Character } from '@shared/characters'
import { cn } from '@/lib/cn'

/**
 * One of the Atlas team: a flat shape with two slanted white eyes. Blinks now and then (not with
 * reduced motion); `thinking` glances up while a reply is being written.
 */
export function AgentAvatar({
  id,
  who,
  size = 28,
  thinking = false,
  className,
  title,
}: {
  id?: string
  who?: Character
  size?: number
  thinking?: boolean
  className?: string
  title?: string
}) {
  const c = who ?? character(id ?? 'atlas')
  const reduce = useReducedMotion()
  const [blink, setBlink] = useState(false)
  useEffect(() => {
    if (reduce) return
    let timer: ReturnType<typeof setTimeout>
    const next = (): void => {
      timer = setTimeout(
        () => {
          setBlink(true)
          timer = setTimeout(() => {
            setBlink(false)
            next()
          }, 130)
        },
        2600 + Math.random() * 4200,
      )
    }
    next()
    return () => clearTimeout(timer)
  }, [reduce])
  const look = thinking ? { x: 3, y: -3 } : { x: 0, y: 0 }
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn('shrink-0 overflow-visible', className)}
    >
      <path d={c.path} fill={c.colour} />
      {c.eyes.map((e, i) => {
        // Chunky slanted strokes, like quote marks; they shrink to a dot on a blink.
        const half = (blink ? 0.06 : 0.5) * c.eyeSize
        const tilt = (i === 0 ? -0.2 : -0.14) * c.eyeSize
        const x = e.x + look.x
        const y = e.y + look.y
        return (
          <line
            key={i}
            x1={x - tilt * (half / (0.5 * c.eyeSize))}
            y1={y + half}
            x2={x + tilt * (half / (0.5 * c.eyeSize))}
            y2={y - half}
            stroke="#fff"
            strokeWidth={c.eyeSize * 0.6}
            strokeLinecap="round"
            style={{ transition: reduce ? undefined : 'all 180ms cubic-bezier(0.2, 0.8, 0.2, 1)' }}
          />
        )
      })}
    </svg>
  )
}
