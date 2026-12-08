import { useMemo } from 'react'
import { GlowEdge } from './GlowEdge'
import { pulseAt } from './pulse'
import { useClock, usePlayback } from './usePlayback'
import './music.css'

interface Config {
  a: string
  b: string
  size: number
  mode: 'sync' | 'idle' | 'still'
}

function readConfig(text: string): Config {
  try {
    const raw = JSON.parse(text) as Partial<Config>
    const ok = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)
    return {
      a: ok(raw.a) ? raw.a : '#a855f7',
      b: ok(raw.b) ? raw.b : '#22d3ee',
      size: typeof raw.size === 'number' ? Math.min(2.5, Math.max(0.4, raw.size)) : 1,
      mode: raw.mode === 'idle' || raw.mode === 'still' ? raw.mode : 'sync',
    }
  } catch {
    return { a: '#a855f7', b: '#22d3ee', size: 1, mode: 'sync' }
  }
}

/** The see-through full-screen window: only the glow round the edge is drawn. */
export function GlowApp({ config }: { config: string }) {
  const cfg = useMemo(() => readConfig(config), [config])
  const playback = usePlayback('live')
  const t = useClock(playback.getTime, cfg.mode === 'sync' && playback.playing)
  const pulse = pulseAt(playback.lyrics, t)
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <GlowEdge
        a={cfg.a}
        b={cfg.b}
        size={cfg.size}
        mode={cfg.mode}
        pulse={playback.playing ? pulse : 0.25}
      />
    </div>
  )
}
