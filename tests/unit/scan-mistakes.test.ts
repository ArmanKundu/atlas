import { describe, expect, it } from 'vitest'
import { mistakeNote, parseScanMistakes } from '../../src/shared/scan-mistakes'

describe('mistakes from a scan', () => {
  it('reads a fenced JSON list and keeps valid entries', () => {
    const text = `Here you go:
\`\`\`json
[
  {"question": "Q3b", "type": "careless", "note": "Dropped the negative sign", "fix": "Check signs when expanding"},
  {"question": "Q5", "type": "made_up", "note": "Used the wrong formula"},
  {"question": "Q6", "type": "concept", "note": ""},
  "nonsense"
]
\`\`\``
    expect(parseScanMistakes(text)).toEqual([
      {
        question: 'Q3b',
        type: 'careless',
        note: 'Dropped the negative sign',
        fix: 'Check signs when expanding',
      },
      { question: 'Q5', type: 'concept', note: 'Used the wrong formula', fix: '' },
    ])
  })

  it('returns nothing for prose or broken JSON', () => {
    expect(parseScanMistakes('All correct, well done!')).toEqual([])
    expect(parseScanMistakes('[{"note": "x",]')).toEqual([])
  })

  it('writes the note with the question', () => {
    expect(
      mistakeNote(
        { question: 'Q2', type: 'concept', note: 'Mixed up mass and moles', fix: '' },
        'Scan 3',
      ),
    ).toBe('Scan 3, Q2: Mixed up mass and moles')
  })
})
