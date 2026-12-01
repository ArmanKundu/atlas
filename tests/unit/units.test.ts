import { describe, expect, it } from 'vitest'
import { readUnits, unitContext, unitRangeOf } from '../../src/shared/units'
import {
  defaultSpec,
  formatById,
  formatForSpec,
  specFingerprint,
  specPrompt,
} from '../../src/shared/vcaa-format'
import { examTitle } from '../../src/shared/exam-compose'

describe('unit focus', () => {
  it('reads the ways a range is written', () => {
    expect(readUnits('1-2')).toBe('12')
    expect(readUnits('Units 3 and 4')).toBe('34')
    expect(readUnits('1–4')).toBe('all')
    expect(readUnits(null)).toBeNull()
    expect(readUnits(unitRangeOf('all'))).toBe('all')
  })

  it('tells the AI to keep Year 11 papers to Units 1 and 2', () => {
    expect(unitContext('12')).toContain('do not teach or test Units 3 and 4')
    const methods = formatById('methods-1')
    if (!methods) throw new Error('missing')
    const spec = { ...defaultSpec(methods), units: '12' as const }
    expect(specPrompt(methods, spec, 0)).toContain('Units 1 and 2 course only')
    expect(formatForSpec(spec)?.subject).toBe('Mathematical Methods Units 1 & 2')
    expect(examTitle(methods, spec)).toContain('Units 1 & 2')
  })

  it('keeps old fingerprints for Units 3 and 4 papers', () => {
    const chem = formatById('chemistry')
    if (!chem) throw new Error('missing')
    const old = defaultSpec(chem)
    expect(specFingerprint({ ...old, units: '34' })).toBe(specFingerprint(old))
    expect(specFingerprint({ ...old, units: '12' })).not.toBe(specFingerprint(old))
  })
})
