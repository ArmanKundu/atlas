import { describe, expect, it } from 'vitest'
import {
  checkDraft,
  feedbackPrompt,
  newEssay,
  overused,
  paragraphsOf,
  quotesIn,
  wordCount,
} from '../../src/shared/essay'

describe('essay workspace', () => {
  it('counts words and paragraphs', () => {
    expect(wordCount('  one two\nthree ')).toBe(3)
    expect(wordCount('')).toBe(0)
    expect(paragraphsOf('Intro here.\n\nBody one.\nBody two.\n\n')).toEqual([
      'Intro here.',
      'Body one.',
      'Body two.',
    ])
  })

  it('finds quotes in straight and curly marks', () => {
    expect(quotesIn('He says "we are free" and “nothing lasts”, then ‘alone again’.')).toEqual([
      'we are free',
      'nothing lasts',
      'alone again',
    ])
  })

  it('flags words leaned on too heavily', () => {
    const text = 'powerful '.repeat(5) + 'symbolism '.repeat(4) + 'the '.repeat(9)
    expect(overused(text)).toEqual([
      { word: 'powerful', count: 5 },
      { word: 'symbolism', count: 4 },
    ])
  })

  it('checks a short informal draft', () => {
    const checks = checkDraft({
      kind: 'text-response',
      contention: '',
      draft: 'I think the novel is sad. My view is clear.',
    })
    const byId = Object.fromEntries(checks.map((c) => [c.id, c]))
    expect(byId.length?.ok).toBe(false)
    expect(byId.structure?.ok).toBe(false)
    expect(byId.voice?.ok).toBe(false)
    expect(byId.voice?.detail).toContain('2 times')
  })

  it('skips the formal voice check for creative pieces', () => {
    const checks = checkDraft({ kind: 'creative', contention: '', draft: 'I ran.' })
    expect(checks.some((c) => c.id === 'voice')).toBe(false)
  })

  it('builds the feedback prompt from the plan and draft', () => {
    const essay = {
      ...newEssay('e', 0),
      prompt: 'Is hope the strongest force?',
      contention: 'Hope sustains but blinds.',
      draft: 'Draft text.',
    }
    essay.paragraphs[0] = { id: 'p', point: 'Hope sustains', evidence: '"the light"' }
    const prompt = feedbackPrompt(essay)
    expect(prompt).toContain('Kind of piece: Text response')
    expect(prompt).toContain('1. Hope sustains (evidence: "the light")')
    expect(prompt).toContain('My draft:\nDraft text.')
  })
})

describe('overused words', () => {
  it('ignores names', () => {
    expect(overused('Miller Miller Miller Miller Miller wrote.')).toEqual([])
  })
})
