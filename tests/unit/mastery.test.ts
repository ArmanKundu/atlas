import { describe, expect, it } from 'vitest'
import { topicMastery } from '../../src/shared/mastery'

const q = (id: string, ...topicIds: string[]) => ({ id, topicIds })
const a = (questionId: string, score: number | null, max: number | null, createdAt: number) => ({
  questionId,
  score,
  max,
  createdAt,
})

describe('topic mastery', () => {
  it('uses the latest marked attempt per question', () => {
    const m = topicMastery(
      ['t'],
      [q('1', 't'), q('2', 't')],
      [a('1', 1, 4, 1), a('1', 4, 4, 2), a('2', 2, 4, 1), a('2', null, 4, 3)],
    )
    expect(m.get('t')).toEqual({
      topicId: 't',
      percent: 75,
      done: 2,
      total: 2,
      level: 'getting-there',
    })
  })

  it('needs three questions to count as mastered', () => {
    const two = topicMastery(['t'], [q('1', 't'), q('2', 't')], [a('1', 5, 5, 1), a('2', 5, 5, 1)])
    expect(two.get('t')?.level).toBe('getting-there')
    const three = topicMastery(
      ['t'],
      [q('1', 't'), q('2', 't'), q('3', 't')],
      [a('1', 5, 5, 1), a('2', 4, 5, 1), a('3', 5, 5, 1)],
    )
    expect(three.get('t')?.level).toBe('mastered')
  })

  it('reports untouched and weak topics', () => {
    const m = topicMastery(['x', 'y'], [q('1', 'y'), q('2')], [a('1', 1, 5, 1)])
    expect(m.get('x')).toEqual({ topicId: 'x', percent: null, done: 0, total: 0, level: 'none' })
    expect(m.get('y')?.level).toBe('learning')
  })
})
