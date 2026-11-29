import { describe, expect, it } from 'vitest'
import {
  BODY_CENTRE,
  BODY_PATH,
  EYES,
  VIEW_BOX,
  gazeToward,
  pupilOffset,
  rawRadius,
  smoothCircular,
} from '@/mascot/shape'

describe('mascot body', () => {
  it('is the Atlas character at twice the size, inside the view box', () => {
    expect(BODY_PATH.startsWith('M60 28H132')).toBe(true)
    const numbers = (BODY_PATH.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
    for (const n of numbers) {
      expect(n).toBeGreaterThanOrEqual(0)
      expect(n).toBeLessThanOrEqual(VIEW_BOX)
    }
  })

  it('keeps both eyes inside the body', () => {
    for (const eye of EYES) {
      expect(eye.cx - eye.r).toBeGreaterThan(40)
      expect(eye.cy + eye.r).toBeLessThan(BODY_CENTRE.y + 60)
    }
    expect(rawRadius(0)).toBeGreaterThan(0)
  })
})

describe('smoothCircular', () => {
  it('preserves the mean and reduces the range', () => {
    const values = [0, 10, 0, 10, 0, 10, 0, 10]
    const smooth = smoothCircular(values, 3, 1)
    const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length
    expect(mean(smooth)).toBeCloseTo(mean(values))
    expect(Math.max(...smooth) - Math.min(...smooth)).toBeLessThan(10)
  })
})

describe('gaze', () => {
  const [eye] = EYES

  it('keeps the pupil inside the eye for any gaze, even an over-long one', () => {
    for (const gaze of [
      { x: 1, y: 0 },
      { x: 0, y: -1 },
      { x: 5, y: 5 },
      { x: -0.3, y: 0.2 },
    ]) {
      const offset = pupilOffset(eye, gaze)
      expect(Math.hypot(offset.x, offset.y)).toBeLessThanOrEqual(eye.r)
    }
  })

  it('looks toward the pointer and saturates with distance', () => {
    const centre = { x: 100, y: 100 }
    expect(gazeToward(centre, centre)).toEqual({ x: 0, y: 0 })

    const near = gazeToward({ x: 140, y: 100 }, centre, 160)
    expect(near.x).toBeCloseTo(0.25)
    expect(near.y).toBeCloseTo(0)

    const far = gazeToward({ x: 100, y: -900 }, centre, 160)
    expect(far.x).toBeCloseTo(0)
    expect(far.y).toBeCloseTo(-1)
  })
})
