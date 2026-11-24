import { describe, expect, it } from 'vitest'
import { parseExam } from '@shared/exam-format'
import { parseEnergySpec, parseGraphSpec, readCallout, readDifficulty } from '@shared/house-style'
import { compileFormula } from '@shared/whiteboard'

describe('readCallout', () => {
  it('reads a box kind and heading', () => {
    expect(readCallout('[!definition] Reciprocal functions')).toEqual({
      kind: 'definition',
      title: 'Reciprocal functions',
    })
    expect(readCallout('[!Your-Turn]')).toEqual({ kind: 'yourturn', title: '' })
    expect(readCallout('[!warning] Careful')?.kind).toBe('misconception')
  })
  it('leaves plain quotes and unknown kinds alone', () => {
    expect(readCallout('A quote from the text')).toBeNull()
    expect(readCallout('[!banana] Hi')).toBeNull()
  })
})

describe('parseGraphSpec', () => {
  it('fills defaults and rejects bad JSON', () => {
    const spec = parseGraphSpec('{"curves": [{"fn": "sec(x)"}], "asymptotes": [{"x": 1.57}]}')
    expect(spec?.x).toEqual([-5, 5])
    expect(spec?.asymptotes).toHaveLength(1)
    expect(parseGraphSpec('not json')).toBeNull()
  })
  it('draws reciprocal trigonometric functions', () => {
    expect(compileFormula('sec(x)')?.(0)).toBeCloseTo(1)
    expect(compileFormula('cosec(x)')?.(Math.PI / 2)).toBeCloseTo(1)
    expect(compileFormula('cot(x)')?.(Math.PI / 4)).toBeCloseTo(1)
  })
})

describe('parseEnergySpec', () => {
  it('fills the house labels', () => {
    const spec = parseEnergySpec('{"reactants": 0, "products": -890, "peak": 150}')
    expect(spec?.yLabel).toBe('Enthalpy (kJ/mol)')
    expect(spec?.reactantsLabel).toBe('Reactants')
    expect(spec?.showEa).toBe(true)
  })
  it('rejects a peak below the levels', () => {
    expect(parseEnergySpec('{"reactants": 0, "products": 50, "peak": 20}')).toBeNull()
    expect(readCallout('[!sim] Try it')?.kind).toBe('simulation')
    expect(readCallout('[!mindmap]')?.kind).toBe('mindmap')
  })
})

describe('difficulty', () => {
  it('is read from a question heading and kept out of the marks', () => {
    expect(readDifficulty('Question 2 (4 marks) [hard]')).toEqual({
      heading: 'Question 2 (4 marks)',
      difficulty: 'hard',
    })
    const exam = parseExam(
      '# T\n## Section B - Extended response\n### Question 1 (3 marks) [medium]\n**a.** Find x. (1 mark)\n**b.** Sketch it. (2 marks)',
    )
    const q = exam.sections[0]?.questions[0]
    expect(q?.difficulty).toBe('medium')
    expect(q?.heading).toBe('Question 1')
    expect(q?.marks).toBe(3)
  })
})

describe('lesson looks', () => {
  it('adds the chosen look to the lesson prompt', async () => {
    const { lessonSystemPrompt } = await import('../../src/main/ai/prompts/lesson')
    const base = { subject: null, level: null, style: 'clear' as const, exam: false }
    expect(lessonSystemPrompt({ ...base, look: 'cartoon' })).toContain('CARTOON STORY')
    expect(lessonSystemPrompt({ ...base, look: 'whiteboard' })).toContain('LIVE TUTOR')
    expect(lessonSystemPrompt({ ...base, look: 'auto' })).not.toContain('Look:')
  })
})
