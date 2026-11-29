import { character } from '@shared/characters'

/**
 * Geometry for the mascot: the Atlas character, a lowercase "a" (D-060), at twice the size of
 * the 100 × 100 shape in shared/characters.
 *
 * All coordinates are in a 200 × 200 view box.
 */

export const VIEW_BOX = 200
export const BODY_CENTRE = { x: 100, y: 104 } as const

export interface Eye {
  cx: number
  cy: number
  r: number
  pupil: number
}

/** Level eyes, a little above the middle. */
export const EYES: readonly [Eye, Eye] = [
  { cx: 108, cy: 90, r: 13, pupil: 6.5 },
  { cx: 142, cy: 84, r: 13, pupil: 6.5 },
]

/** The resting glance: up and to the right. */
export const REST_GAZE = { x: 0.62, y: -0.5 } as const

const SAMPLES = 360
const HALF_WIDTH = 84
const HALF_HEIGHT = 80
/** Superellipse exponent: 2 is an ellipse, higher is squarer. */
const SQUARENESS = 3.6

/**
 * Radius of the body at `angle` (radians, 0 = straight up, clockwise): a squircle, a touch
 * flatter at the bottom so the character sits.
 */
export function rawRadius(angle: number): number {
  const sx = Math.abs(Math.sin(angle)) / HALF_WIDTH
  const below = Math.cos(angle) < 0
  const sy = Math.abs(Math.cos(angle)) / (below ? HALF_HEIGHT * 1.04 : HALF_HEIGHT)
  return (sx ** SQUARENESS + sy ** SQUARENESS) ** (-1 / SQUARENESS)
}

/** Circular moving average: rounds both the spike tips and the valleys. */
export function smoothCircular(
  values: readonly number[],
  window: number,
  passes: number,
): number[] {
  let current = [...values]
  const half = Math.floor(window / 2)
  const n = current.length
  for (let pass = 0; pass < passes; pass++) {
    const next = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      let sum = 0
      for (let k = -half; k <= half; k++) sum += current[(i + k + n) % n] ?? 0
      next[i] = sum / (2 * half + 1)
    }
    current = next
  }
  return current
}

function round(value: number): string {
  return value.toFixed(2)
}

/** The closed SVG path of the body. */
export function buildBodyPath(): string {
  const raw = Array.from({ length: SAMPLES }, (_, i) => rawRadius((i / SAMPLES) * 2 * Math.PI))
  const radii = smoothCircular(raw, 5, 1)
  const points = radii.map((radius, i) => {
    const angle = (i / SAMPLES) * 2 * Math.PI
    const x = BODY_CENTRE.x + radius * Math.sin(angle)
    const y = BODY_CENTRE.y - radius * Math.cos(angle)
    return `${round(x)} ${round(y)}`
  })
  return `M${points.join('L')}Z`
}

/** Scales every number in an SVG path. */
export function scalePath(path: string, k: number): string {
  return path.replace(/-?\d+(?:\.\d+)?/g, (n) => String(Math.round(Number(n) * k * 100) / 100))
}

export const BODY_PATH = scalePath(character('atlas').path, VIEW_BOX / 100)

/**
 * Where the pupil sits for a gaze direction. `gaze` is a vector with length ≤ 1; the pupil
 * travels to the rim of the eye, so it is cut by the edge rather than floating in the middle.
 */
export function pupilOffset(eye: Eye, gaze: { x: number; y: number }): { x: number; y: number } {
  const length = Math.hypot(gaze.x, gaze.y)
  const scale = length > 1 ? 1 / length : 1
  const travel = eye.r - eye.pupil * 0.82
  return { x: gaze.x * scale * travel, y: gaze.y * scale * travel }
}

/** Turns a pointer position into a gaze vector for an element centred at (cx, cy). */
export function gazeToward(
  pointer: { x: number; y: number },
  centre: { x: number; y: number },
  reach = 160,
): { x: number; y: number } {
  const dx = pointer.x - centre.x
  const dy = pointer.y - centre.y
  const distance = Math.hypot(dx, dy)
  if (distance < 1) return { x: 0, y: 0 }
  const strength = Math.min(1, distance / reach)
  return { x: (dx / distance) * strength, y: (dy / distance) * strength }
}
