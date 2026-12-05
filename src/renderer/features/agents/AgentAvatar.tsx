import { useEffect, useId, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { character, type Character } from '@shared/characters'
import { glowOf } from '@/design/glow'
import { cn } from '@/lib/cn'

/**
 * One of the Atlas team: a flat shape in the character's colour with two slanted white eyes.
 * Only Atlas itself is drawn like the app icon (D-072), a white body glowing blue from inside. Blinks now and then (not with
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
  const gid = `glow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const glow = glowOf(c.colour)
  // Small avatars keep more colour, so the shape still reads at a glance.
  const small = size <= 32
  const glowing = c.id === 'atlas'
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn('shrink-0 overflow-visible', className)}
      style={
        glowing
          ? {
              filter: `drop-shadow(0 ${size > 40 ? 3 : 1}px ${size > 40 ? 6 : 2}px ${glow.shadow})`,
            }
          : undefined
      }
    >
      {glowing ? (
        <>
          <defs>
            <radialGradient id={gid} gradientUnits="userSpaceOnUse" cx={54} cy={56} r={44}>
              <stop offset="0" stopColor={glow.core} />
              <stop offset={small ? 0.62 : 0.5} stopColor={glow.mid} />
              <stop offset={small ? 0.98 : 0.86} stopColor="#ffffff" />
            </radialGradient>
          </defs>
          <path
            d={c.path}
            fill={`url(#${gid})`}
            stroke={small ? glow.mid : glow.rim}
            strokeWidth={small ? 3 : 2.5}
          />
        </>
      ) : (
        <path d={c.path} fill={c.colour} />
      )}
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
