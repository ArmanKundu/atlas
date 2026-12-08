import type { CSSProperties } from 'react'

/**
 * A soft coloured light running round the edge, in two colours. `pulse` (0 to 1) is how bright
 * it is right now; `mode` chooses whether it follows the words, breathes on its own, or holds.
 */
export function GlowEdge({
  a,
  b,
  size,
  pulse,
  mode,
}: {
  a: string
  b: string
  size: number
  pulse: number
  mode: 'sync' | 'idle' | 'still'
}) {
  const level = mode === 'sync' ? pulse : 0.75
  const style = {
    '--ga-1': a,
    '--ga-2': b,
    '--gt': `${Math.round(5 * size * (0.8 + level * 0.5))}px`,
    '--gb': `${Math.round(22 * size * (0.7 + level))}px`,
    '--gp': String(0.45 + level * 0.55),
  } as CSSProperties
  return (
    <div className="mx-glow" data-mode={mode} style={style} aria-hidden>
      <div className="mx-glow-ring mx-glow-soft" />
      <div className="mx-glow-ring mx-glow-sharp" />
    </div>
  )
}
