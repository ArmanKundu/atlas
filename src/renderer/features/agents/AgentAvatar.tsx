import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { character, type Character } from '@shared/characters'
import { cn } from '@/lib/cn'

/**
 * One of the Atlas team: a flat shape with two white oval eyes. Blinks now and then (not with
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
  const look = thinking ? { x: 2.5, y: -4 } : { x: 0, y: 0 }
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
      {c.eyes.map((e, i) => (
        <ellipse
          key={i}
          cx={e.x + look.x}
          cy={e.y + look.y}
          rx={c.eyeSize * 0.62}
          ry={blink ? 0.9 : c.eyeSize}
          fill="#fff"
          style={{ transition: reduce ? undefined : 'cy 260ms ease, cx 260ms ease, ry 90ms ease' }}
        />
      ))}
    </svg>
  )
}
