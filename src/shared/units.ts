/**
 * Which units of a VCE subject the student is doing. Year 11 students sit Units 1 and 2, Year 12
 * students Units 3 and 4; the AI keeps to those units unless the student asks for more, and the
 * exam builder makes papers for them. Stored on the subject as `unitRange` ("1-2", "3-4", "1-4").
 */
export type UnitFocus = '12' | '34' | 'all'

export const UNIT_FOCI: { value: UnitFocus; label: string; short: string }[] = [
  { value: '12', label: 'Units 1 & 2', short: '1 & 2' },
  { value: '34', label: 'Units 3 & 4', short: '3 & 4' },
  { value: 'all', label: 'Units 1–4', short: '1–4' },
]

/** Reads a stored range ("1-2", "Units 3 and 4", "1–4"); null when nothing is set. */
export function readUnits(range: string | null | undefined): UnitFocus | null {
  const digits = (range ?? '').replace(/[^1-4]/g, '')
  if (!digits) return null
  const lo = Math.min(...[...digits].map(Number))
  const hi = Math.max(...[...digits].map(Number))
  if (hi <= 2) return '12'
  if (lo >= 3) return '34'
  return 'all'
}

/** The value written to `unitRange`. */
export const unitRangeOf = (focus: UnitFocus): string =>
  focus === '12' ? '1-2' : focus === '34' ? '3-4' : '1-4'

export const unitLabel = (focus: UnitFocus): string =>
  UNIT_FOCI.find((u) => u.value === focus)?.label ?? 'Units 3 & 4'

/** One line for the AI: which units' content to use and what to leave out. */
export function unitContext(focus: UnitFocus): string {
  if (focus === '12')
    return 'The student is doing Units 1 and 2 (Year 11) of this subject. Use only Units 1 and 2 content and the Units 1 and 2 study design; do not teach or test Units 3 and 4 content unless the student asks for it.'
  if (focus === '34')
    return 'The student is doing Units 3 and 4 (Year 12) of this subject. Use the Units 3 and 4 study design; Units 1 and 2 content is assumed knowledge.'
  return 'The student wants Units 1 to 4 of this subject: Units 3 and 4 content, with Units 1 and 2 content included as well.'
}

/** What an exam's topics cover when the student picked no topics. */
export function unitCourse(focus: UnitFocus): string {
  if (focus === '12')
    return 'the whole Units 1 and 2 course only (no Units 3 and 4 content). It is an end-of-year Units 1 and 2 exam laid out like the Units 3 and 4 paper, the way tutoring companies set Year 11 mock exams'
  if (focus === 'all')
    return 'Units 1 to 4: mostly Units 3 and 4, with about a quarter of the marks on Units 1 and 2 content'
  return 'the whole Units 3 and 4 course'
}
