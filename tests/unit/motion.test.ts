import { describe, expect, it } from 'vitest'
import { motionPoint, placeAt, type MoveSpec } from '../../src/shared/motion'
import { expandKit, KITS, kitCatalogue } from '../../src/shared/lesson-kits'
import { parseLesson } from '../../src/shared/lesson'

const from: [number, number, number] = [0, 0, 0]

describe('motion paths', () => {
  it('an arc starts and lands where asked and peaks halfway', () => {
    const m: MoveSpec = { id: 'b', path: 'arc', to: [6, 0, 0], height: 2 }
    expect(motionPoint(m, from, 0).p).toEqual([0, 0, 0])
    expect(motionPoint(m, from, 1).p).toEqual([6, 0, 0])
    expect(motionPoint(m, from, 0.5).p[2]).toBeCloseTo(2)
  })

  it('each bounce is lower than the one before', () => {
    const m: MoveSpec = { id: 'b', path: 'bounce', to: [6, 0, 0], height: 2, bounces: 3 }
    const peaks: number[] = []
    let last = 0
    let rising = true
    for (let i = 1; i <= 600; i++) {
      const z = motionPoint(m, from, i / 600).p[2]
      if (rising && z < last) {
        peaks.push(last)
        rising = false
      } else if (!rising && z > last) rising = true
      last = z
    }
    expect(peaks).toHaveLength(3)
    expect(peaks[0]).toBeGreaterThan(peaks[1] ?? 0)
    expect(peaks[1]).toBeGreaterThan(peaks[2] ?? 0)
    expect(motionPoint(m, from, 1).p).toEqual([6, 0, 0])
  })

  it('a pendulum swings either side of straight down and keeps its length', () => {
    const m: MoveSpec = { id: 'p', path: 'swing', angle: 30, turns: 1 }
    const a = motionPoint(m, from, 0.25)
    const b = motionPoint(m, from, 0.75)
    expect(a.swing).toBeCloseTo(Math.PI / 6)
    expect(b.swing).toBeCloseTo(-Math.PI / 6)
    expect(Math.hypot(a.p[0], a.p[2] - 2)).toBeCloseTo(2)
    expect(Math.sign(a.p[0])).toBe(-Math.sign(b.p[0]))
  })

  it('a swinging ball drifts sideways late, and an orbit comes back round', () => {
    const curve: MoveSpec = { id: 'b', path: 'curve', to: [10, 0, 0], drift: 1 }
    expect(Math.abs(motionPoint(curve, from, 0.3).p[1])).toBeLessThan(0.2)
    expect(motionPoint(curve, from, 1).p[1]).toBeCloseTo(1)
    const orbit: MoveSpec = { id: 'e', path: 'orbit', to: [0, 0, 0], turns: 1 }
    const start: [number, number, number] = [3, 0, 0]
    const back = motionPoint(orbit, start, 1).p
    expect(back[0]).toBeCloseTo(3)
    expect(back[1]).toBeCloseTo(0)
  })

  it('moves chain: each starts where the last one left the part', () => {
    const cues = [
      { at: 0, len: 4, move: [{ id: 'b', to: [2, 0, 0] as [number, number, number], dur: 1 }] },
      { at: 4, len: 4, move: [{ id: 'b', to: [2, 3, 0] as [number, number, number], dur: 1 }] },
    ]
    expect(placeAt('b', [0, 0, 0], cues, 3).p).toEqual([2, 0, 0])
    expect(placeAt('b', [0, 0, 0], cues, 10).p).toEqual([2, 3, 0])
    expect(placeAt('x', [1, 1, 1], cues, 10).p).toEqual([1, 1, 1])
  })
})

describe('kits', () => {
  it('every kit expands to a group of valid shapes, and unknown kits are dropped', () => {
    for (const name of Object.keys(KITS)) {
      const lesson = parseLesson(
        JSON.stringify({
          scenes: [
            {
              say: 'x',
              model: { objects: [{ k: 'kit', kit: name, id: 'k', at: [0, 0, 1], label: 'It' }] },
            },
          ],
        }),
      )
      const obj = lesson?.scenes[0]?.model?.objects[0]
      expect(obj?.k, name).toBe('group')
      if (obj?.k === 'group') expect(obj.parts.length, name).toBeGreaterThan(0)
    }
    expect(expandKit({ k: 'kit', kit: 'unicorn' })).toBeNull()
    expect(kitCatalogue()).toContain('"cricket-ball"')
  })

  it('reads named shots, cuts, motion and trails from a scene', () => {
    const lesson = parseLesson(
      JSON.stringify({
        scenes: [
          { say: 'a', model: { objects: [{ k: 'kit', kit: 'ball', id: 'b' }] } },
          {
            say: 'b',
            shot: 'close:b',
            cut: true,
            trail: ['b'],
            move: [
              { id: 'b', to: [4, 0, 0], path: 'bounce', bounces: 2 },
              { id: 'b', path: 'nonsense' },
            ],
          },
          { say: 'c', shot: 'from the moon' },
        ],
      }),
    )
    const d = lesson?.scenes[1]?.directions
    expect(d?.shot).toBe('close:b')
    expect(d?.cut).toBe(true)
    expect(d?.trail).toEqual(['b'])
    expect(d?.move).toHaveLength(1)
    expect(d?.move[0]?.path).toBe('bounce')
    expect(lesson?.scenes[2]?.directions.shot).toBeNull()
  })
})
