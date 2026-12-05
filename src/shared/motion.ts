/**
 * Motion the AI asks for in a word and Atlas works out frame by frame, so a lesson never has to
 * spell out a path point by point: a ball flying in an arc, bouncing, swinging late, a pendulum,
 * an orbit. Pure functions of time, so a video renders the same every time and a trail can be
 * drawn by asking where something was a moment ago.
 *
 * Points are [x, y, z] with z up, the lesson's own 3D coordinates.
 */

export type Pt = [number, number, number]

export const MOTION_PATHS = ['line', 'arc', 'bounce', 'swing', 'orbit', 'curve'] as const
export type MotionPath = (typeof MOTION_PATHS)[number]

export interface MoveSpec {
  id: string
  /** Where it ends up (line, arc, bounce, curve), or the centre to go round (orbit). */
  to?: Pt
  path?: MotionPath
  /** Arc and bounce: how high it goes (the first bounce for bounce). */
  height?: number
  /** Bounce: how many hops. */
  bounces?: number
  /** Swing and orbit: how many full swings or laps in `dur` (they keep going afterwards). */
  turns?: number
  /** Curve: how far it drifts sideways by the end, late like a swinging ball. */
  drift?: number
  /** Swing: the widest angle either side, in degrees. */
  angle?: number
  /** Swing: the point it hangs from (2 above its start when left out). */
  pivot?: Pt
  /** Seconds the move takes. */
  dur?: number
  /** Seconds into the scene it starts. */
  delay?: number
  /** Turns per second it spins while it moves (a ball's seam wobbling, a planet turning). */
  spin?: number
  /** The axis it spins about (z, straight up, when left out). */
  axis?: Pt
}

export interface Placed {
  p: Pt
  /** Swing only: the angle (radians) it is turned about the y axis, so a pendulum hangs right. */
  swing: number
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const smooth = (v: number): number => {
  const t = clamp01(v)
  return t * t * (3 - 2 * t)
}
const lerp = (a: Pt, b: Pt, k: number): Pt => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
]
const dist = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])

/** True for motions that keep going once started (a pendulum, an orbit). */
export const repeats = (m: MoveSpec): boolean => m.path === 'swing' || m.path === 'orbit'

/**
 * Where something that started at `from` is, `u` of the way through its move (u = elapsed / dur;
 * above 1 for motions that keep going).
 */
export function motionPoint(m: MoveSpec, from: Pt, u: number): Placed {
  const to = m.to ?? from
  switch (m.path) {
    case 'arc': {
      const k = clamp01(u)
      const h = m.height ?? Math.max(1, dist(from, to) / 3)
      const p = lerp(from, to, k)
      p[2] += 4 * h * k * (1 - k)
      return { p, swing: 0 }
    }
    case 'bounce': {
      const k = clamp01(u)
      const n = Math.max(1, Math.min(8, Math.round(m.bounces ?? 3)))
      const h0 = m.height ?? 2
      // Each hop is lower (60% of the height) and quicker (time goes with the square root).
      const heights = Array.from({ length: n }, (_, i) => h0 * 0.6 ** i)
      const times = heights.map(Math.sqrt)
      const total = times.reduce((a, b) => a + b, 0)
      let t = k * total
      let hop = 0
      while (hop < n - 1 && t > (times[hop] ?? 0)) t -= times[hop++] ?? 0
      const f = clamp01(t / (times[hop] ?? 1))
      const p = lerp(from, to, k)
      p[2] += 4 * (heights[hop] ?? 0) * f * (1 - f)
      return { p, swing: 0 }
    }
    case 'curve': {
      // Straight along at first, then bending sideways more and more: late swing.
      const k = smooth(u)
      const p = lerp(from, to, k)
      const dx = to[0] - from[0]
      const dy = to[1] - from[1]
      const len = Math.hypot(dx, dy) || 1
      const side = (m.drift ?? 1) * k * k
      p[0] += (-dy / len) * side
      p[1] += (dx / len) * side
      return { p, swing: 0 }
    }
    case 'swing': {
      const pivot = m.pivot ?? [from[0], from[1], from[2] + 2]
      const amp = ((m.angle ?? 30) * Math.PI) / 180
      const theta = amp * Math.sin(2 * Math.PI * (m.turns ?? 1) * Math.max(0, u))
      // Turn the offset from the pivot about the y axis.
      const ox = from[0] - pivot[0]
      const oz = from[2] - pivot[2]
      const c = Math.cos(theta)
      const s = Math.sin(theta)
      return {
        p: [pivot[0] + ox * c + oz * s, from[1], pivot[2] - ox * s + oz * c],
        swing: theta,
      }
    }
    case 'orbit': {
      const centre = m.to ?? [0, 0, from[2]]
      const r = Math.hypot(from[0] - centre[0], from[1] - centre[1]) || 1
      const start = Math.atan2(from[1] - centre[1], from[0] - centre[0])
      const a = start + 2 * Math.PI * (m.turns ?? 1) * Math.max(0, u)
      return { p: [centre[0] + r * Math.cos(a), centre[1] + r * Math.sin(a), from[2]], swing: 0 }
    }
    default:
      return { p: lerp(from, to, smooth(u)), swing: 0 }
  }
}

/** How long a move takes: as asked, or most of its scene (between 0.8 and 6 seconds). */
export function moveSeconds(m: MoveSpec, sceneSeconds: number): number {
  if (m.dur && m.dur > 0) return Math.min(30, m.dur)
  return Math.min(6, Math.max(0.8, sceneSeconds * 0.75))
}

/**
 * Where a part is at model time `time`, starting from `home` and applying every move asked for
 * it so far, in order (each move starts from where the last one left it).
 */
export function placeAt(
  id: string,
  home: Pt,
  cues: { at: number; len: number; move: MoveSpec[] }[],
  time: number,
): Placed & { spin: { turns: number; axis: Pt } | null } {
  let p = home
  let swing = 0
  let spin: { turns: number; axis: Pt } | null = null
  for (const c of cues) {
    const m = c.move.find((x) => x.id === id)
    if (!m || time < c.at) continue
    const start = c.at + (m.delay ?? 0.15)
    const u = (time - start) / moveSeconds(m, c.len)
    if (u <= 0) continue
    const placed = motionPoint(m, p, repeats(m) ? u : Math.min(1, u))
    p = placed.p
    swing = placed.swing
    if (m.spin) spin = { turns: m.spin * Math.max(0, time - start), axis: m.axis ?? [0, 0, 1] }
  }
  return { p, swing, spin }
}
