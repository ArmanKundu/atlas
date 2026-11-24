import { describe, expect, it } from 'vitest'
import { mastered, nextQuestion, record, TERMS } from '../../src/renderer/features/drills/drill'

/** A repeatable random sequence for the tests. */
function seeded(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

describe('command-term drill', () => {
  it('asks a fair question with four different options and one right answer', () => {
    const random = seeded(7)
    for (let i = 0; i < 50; i++) {
      const q = nextQuestion({}, random)
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options).size).toBe(4)
      expect(q.answer).toBeGreaterThanOrEqual(0)
      if (q.kind === 'pick-term') expect(q.options[q.answer]).toBe(q.term)
    }
  })

  it('never repeats the last term', () => {
    const random = seeded(3)
    for (let i = 0; i < 30; i++)
      expect(nextQuestion({}, random, 'explain').term).not.toBe('explain')
  })

  it('brings missed terms back more often than known ones', () => {
    const boxes = Object.fromEntries(TERMS.map((t) => [t, 4]))
    boxes.evaluate = 0
    const random = seeded(11)
    let hits = 0
    for (let i = 0; i < 400; i++) if (nextQuestion(boxes, random).term === 'evaluate') hits++
    // Box 0 weighs 8 against 1 for each of the others: far above an even share (400 / 28 ≈ 14).
    expect(hits).toBeGreaterThan(60)
  })

  it('moves terms between boxes', () => {
    let boxes = record({}, 'state', true)
    boxes = record(boxes, 'state', true)
    expect(boxes.state).toBe(2)
    expect(record(boxes, 'state', false).state).toBe(0)
    const all = Object.fromEntries(TERMS.map((t) => [t, 4]))
    expect(mastered(all)).toBe(TERMS.length)
  })
})
