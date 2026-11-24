import { describe, expect, it } from 'vitest'
import { isStudyDesignQuestion, studyDesignRule } from '../../src/main/ai/service'

describe('study design answers', () => {
  it('spots questions about what the course covers', () => {
    expect(isStudyDesignQuestion('Is the Arrhenius equation in the study design?')).toBe(true)
    expect(isStudyDesignQuestion('Do I need to know Hess’s law?')).toBe(true)
    expect(isStudyDesignQuestion('is integration by parts in the methods course')).toBe(true)
    expect(isStudyDesignQuestion('Is NMR examinable?')).toBe(true)
    expect(isStudyDesignQuestion('Explain how a galvanic cell works')).toBe(false)
    expect(isStudyDesignQuestion('Solve x^2 = 4')).toBe(false)
  })

  it('asks for the dot point when the study design is there, and says so when it is not', () => {
    expect(studyDesignRule([1, 2])).toContain('[1], [2]')
    expect(studyDesignRule([1])).toContain('word for word')
    expect(studyDesignRule([])).toContain('has not imported')
  })
})
