import { describe, expect, it } from 'vitest'
import {
  classifyBooklet,
  pairBooklets,
  contourPlace,
  copyFromName,
  slotFromName,
  groupBooklets,
  placeFiles,
  placeFromPath,
  placeFolder,
  weekFolderName,
  weekFolders,
  weekTitle,
} from '../../src/shared/booklets'
import {
  brainSummary,
  formatRanges,
  logbookSubject,
  markPrinted,
  parseRanges,
  planBook,
  printState,
  readEntry,
  readLiveMark,
  type LogbookEntry,
} from '../../src/shared/logbook'

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('missing')
  return value
}

const chem = must(logbookSubject('chemistry'))

const entry = (id: string, aos: string, at: number): LogbookEntry =>
  readEntry(
    JSON.stringify({
      aos,
      kk: `${aos}.1`,
      topic: `Topic ${id}`,
      of: 3,
      got: 1,
      parts: [{ l: 'a', q: 'q', m: 3 }],
    }),
    chem,
    { id, now: at, source: '', marks: null },
  ) as LogbookEntry

describe('planBook', () => {
  it('lays out cover, contents, then divider, log and front/back per entry', () => {
    const pages = planBook(chem, [entry('a', '3.1', 1), entry('b', '4.2', 2), entry('c', '3.1', 3)])
    expect(pages[0]?.kind).toBe('cover')
    expect(pages[0]?.pg).toBeNull()
    expect(pages.slice(1, 6).map((p) => p.sig)).toEqual([
      'contents',
      'div:3.1',
      'log:3.1',
      'front:a',
      'back:a',
    ])
    expect(pages.find((p) => p.sig === 'front:c')?.number).toBe('3.1.02')
    // Numbered pages run 1..n with no gaps.
    const numbers = pages.filter((p) => p.pg !== null).map((p) => p.pg)
    expect(numbers).toEqual(numbers.map((_, i) => i + 1))
    // 1 contents + 5 areas × 2 + 3 entries × 2.
    expect(numbers.length).toBe(1 + 10 + 6)
  })

  it('flags printed pages that changed, and leaves untouched ones alone', () => {
    const before = planBook(chem, [entry('a', '3.1', 1)])
    const printed = markPrinted({}, before, 100)
    const after = planBook(chem, [entry('a', '3.1', 1), entry('b', '3.1', 2)])
    const state = (sig: string) => printState(must(after.find((p) => p.sig === sig)), printed)
    expect(state('front:a')).toBe('printed')
    expect(state('div:4.1')).toBe('printed')
    expect(state('log:3.1')).toBe('changed')
    expect(state('contents')).toBe('changed')
    expect(state('front:b')).toBe('new')
  })
})

describe('page ranges', () => {
  it('parses and formats ranges, ignoring junk and pages past the end', () => {
    expect(parseRanges('1-3, 7, 9-8, x, 40', 10)).toEqual([1, 2, 3, 7, 8, 9])
    expect(formatRanges([7, 1, 2, 3, 9, 8])).toBe('1-3, 7-9')
    expect(formatRanges([])).toBe('')
  })
})

describe('readEntry', () => {
  it('reads the compact format and clamps what the AI gets wrong', () => {
    const e = readEntry(
      'Here you go: {"aos":"9.9","kk":"nope","topic":"Calorimetry","of":4,"got":7,"chilli":5,"status":"slip","slip":"You know q=mcΔT.","parts":[{"l":"a","q":"Find ΔH","m":4,"space":"grid"}],"sol":[{"l":"a","trig":"t","steps":[["q = mcΔT","(1M)"],"bare step"]}],"kt":["one","two","three","four"]}',
      chem,
      { id: 'x', now: 5, source: 'VCAA 2024', marks: null },
    ) as LogbookEntry
    expect(e.aos).toBe('3.1')
    expect(e.kk).toBe('3.1.1')
    expect(e.got).toBe(4)
    expect(e.chilli).toBe(3)
    expect(e.status).toBe('slip')
    expect(e.parts[0]?.space).toBe('grid')
    expect(e.sol[0]?.steps[1]).toEqual(['bare step', ''])
    expect(e.kt).toHaveLength(3)
    expect(e.source).toBe('VCAA 2024')
  })

  it('returns null for a reply with no JSON', () => {
    expect(readEntry('sorry, I cannot', chem, { id: 'x', now: 1, source: '', marks: 2 })).toBeNull()
  })

  it('reads live marks', () => {
    expect(readLiveMark('{"score":2,"max":3,"good":["ok"],"fix":[],"next":"units"}')).toEqual({
      score: 2,
      max: 3,
      good: ['ok'],
      fix: [],
      next: 'units',
    })
  })
})

describe('brainSummary', () => {
  it('builds the subject → area → key knowledge tree and the hotspots', () => {
    const list = [entry('a', '3.1', 1), entry('b', '3.1', 2), entry('c', '4.2', 3)]
    const s = brainSummary(list, 10)
    expect(s.total).toBe(3)
    expect(s.tree[0]?.label).toBe('Chemistry')
    expect(s.tree[0]?.children.map((c) => c.count)).toEqual([2, 1])
    expect(s.hotspots[0]).toMatchObject({ kk: '3.1.1', count: 2 })
    expect(s.marksLost).toBe(6)
  })
})

describe('Contour booklets', () => {
  it('reads week, title, kind and whether it is solved', () => {
    expect(
      classifyBooklet('CH34 [1.2] - Energy Calculations & Enthalpy - Homework - Solutions.pdf'),
    ).toEqual({
      code: 'CH34',
      week: '1.2',
      title: 'Energy Calculations & Enthalpy',
      kind: 'homework',
      solved: true,
    })
    expect(
      classifyBooklet(
        'CH34 [1.2] - Energy Calculations & Enthalpy - Class Annotations (Mastery).pdf',
      ),
    ).toMatchObject({ kind: 'class', solved: true })
    expect(classifyBooklet('2023 chem exam.pdf')).toBeNull()
  })

  it('pairs blank booklets with their solutions, in week order', () => {
    const f = (id: string, name: string) => ({ id, name, subjectId: null })
    const pairs = pairBooklets([
      f('1', 'CH34 [1.2] - Energy - Homework - Solutions.pdf'),
      f('2', 'CH34 [1.2] - Energy - Homework.pdf'),
      f('3', 'CH34 [1.1] - Thermo - Workshop.pdf'),
      f('4', 'CH34 [1.10] - Later - Class Booklet.pdf'),
    ])
    expect(pairs.map((p) => p.week)).toEqual(['1.1', '1.2', '1.10'])
    const hw = must(pairs.find((p) => p.kind === 'homework'))
    expect(hw.paper.id).toBe('2')
    expect(hw.solutions?.id).toBe('1')
    expect(hw.subjectKey).toBe('chemistry')
  })

  it('sorts a week into Drive-style folders: class [1.N] with workshop [0.N]', () => {
    const f = (id: string, name: string) => ({ id, name, subjectId: null })
    const folders = weekFolders([
      f('w', 'CH34 [0.1] - Welcome to Contour - Workbook.pdf'),
      f('c', 'CH34 [1.1] - Thermochemistry - Class Booklet.pdf'),
      f('a', 'VCE-CH34 [1.1] - Thermochemistry - Workbook Annotations.pdf'),
      f('h', 'CH34 [1.1] - Thermochemistry - Homework - Solutions.pdf'),
      f('k', 'CH34 [0.1] - Thermochemistry & Energy Calculations - Workshop.pdf'),
      f('ka', 'MM34 [0.1] - Thermo - Workshop Annotations (Mastery).pdf'),
    ])
    expect(folders.map((x) => weekFolderName(x))).toEqual([
      'Week 0 - Welcome to Contour',
      'Week 1 - Thermochemistry',
    ])
    expect(folders[1]?.files.map((x) => x.slot)).toEqual([
      'class',
      'annotations',
      'homework',
      'workshop',
      'workshopAnnotations',
    ])
  })

  it('places files as Unit › Week › Class notes or Workshops, and which copy', () => {
    expect(contourPlace('CH34 [1.2] - Energy - Homework - Solutions.pdf')).toEqual({
      kind: 'booklet',
      unit: 3,
      week: '2',
      section: 'class',
      copy: 'homework',
    })
    expect(contourPlace('CH34 [0.1] - Thermo - Workshop.pdf')).toMatchObject({
      section: 'workshop',
      copy: 'blank',
      week: '1',
    })
    expect(contourPlace('CH34 [3.1] - Organic - Class Booklet.pdf').unit).toBe(4)
    expect(contourPlace('VCE Chemistry Data Book 2026.pdf').kind).toBe('databook')
    expect(contourPlace("Haram's notes - redox.pdf").kind).toBe('notes')
    const files = placeFiles(
      [
        { id: 'a', name: 'CH34 [1.1] - Thermochemistry - Class Booklet.pdf', subjectId: null },
        { id: 'b', name: 'CH34 [0.1] - Thermo & Energy - Workshop.pdf', subjectId: null },
      ],
      { b: { copy: 'annotated' } },
    )
    // v0.5.14 stored "annotated"; a plain name then counts as the student's own copy.
    expect(files[1]?.place.copy).toBe('mine')
    expect(weekTitle(files, 3, '1')).toBe('Thermochemistry')
    expect(placeFolder(must(files[1]).place, 'Thermochemistry')).toBe(
      'Unit 3/Week 1 - Thermochemistry/Workshops',
    )
  })

  it('trusts the Drive folders the student already sorted over the file name', () => {
    expect(
      placeFromPath('Unit 3/Week 1/Workshop/Annotated/Copy of CH34 [0.2] - Gas - Workshop.pdf'),
    ).toEqual({ kind: 'booklet', unit: 3, week: '1', section: 'workshop', copy: 'annotated' })
    expect(placeFromPath('Herambh Notes/Chem notes.pdf').kind).toBe('notes')
    expect(placeFromPath('2026 Chemistry Data Book.pdf')).toEqual({})
    const [mine] = placeFiles([
      {
        id: 'x',
        name: 'CH34 [1.1] - Thermochemistry - Class Booklet (Arman).pdf',
        subjectId: null,
        path: 'Chemistry - 3-4/Unit 3/Week 1/Class Notes/Annotated/x.pdf',
      },
    ])
    expect(mine?.place).toMatchObject({ section: 'class', copy: 'mine', week: '1' })
    const [odd] = placeFiles([
      {
        id: 'y',
        name: 'scan.pdf',
        subjectId: null,
        path: 'Unit 4/Week 3/Class Notes/Blank/scan.pdf',
      },
    ])
    expect(odd?.place).toEqual({
      kind: 'booklet',
      unit: 4,
      week: '3',
      section: 'class',
      copy: 'blank',
    })
  })

  it('sorts a dropped week by name into booklet and copy', () => {
    expect(slotFromName('CH34 [0.2] - Gas - Workshop Annotations.pdf')).toEqual({
      section: 'workshop',
      copy: 'tutor',
    })
    expect(slotFromName('CH34 [1.2] - Enthalpy - Homework - Solutions.pdf')).toEqual({
      section: 'class',
      copy: 'homework',
    })
    expect(slotFromName('scan (Arman).pdf')).toEqual({ section: 'class', copy: 'mine' })
  })

  it('tells the four copies apart by the end of the name', () => {
    const base = 'CH34 [1.1] - Thermochemistry - '
    expect(copyFromName(`${base}Class Booklet.pdf`)).toBe('blank')
    expect(copyFromName(`${base}Class Booklet.pdf.pdf`)).toBe('blank')
    expect(copyFromName(`${base}Homework - Solutions.pdf`)).toBe('homework')
    expect(copyFromName(`${base}Class Annotations (Mastery).pdf`)).toBe('tutor')
    expect(copyFromName(`${base}Class Booklet (Arman).pdf.pdf`)).toBe('mine')
    expect(copyFromName('Copy of CH34 [0.2] - Gas - Workshop.pdf')).toBe('mine')
    expect(contourPlace('CH34 [0.1] - Thermo - Workshop Annotations.pdf').copy).toBe('tutor')
    expect(contourPlace('CH34 [1.3] Energy Efficiency - Gas Calculations Class.pdf')).toMatchObject(
      { week: '3', section: 'class', copy: 'blank' },
    )
  })

  it('groups a week into booklets with a copy each, from a flat week folder', () => {
    const at = 'Unit 3/Week 1/'
    const names = [
      'CH34 [1.1] - Thermochemistry - Class Booklet.pdf',
      'CH34 [1.1] - Thermochemistry - Homework - Solutions.pdf',
      'CH34 [1.1] - Thermochemistry - Class Annotations.pdf',
      'CH34 [1.1] - Thermochemistry - Class Booklet (Arman).pdf',
      'CH34 [0.1] - Thermo & Energy - Workshop.pdf',
      'CH34 [0.1] - Thermo & Energy - Workshop (Arman).pdf',
    ]
    const files = placeFiles(
      [
        ...names.map((name, i) => ({ id: `f${i}`, name, subjectId: null, path: at + name })),
        // Added by hand into the workshop's tutor slot under a camera-roll name.
        { id: 'scan', name: 'IMG_0042.pdf', subjectId: null },
      ],
      { scan: { kind: 'booklet', unit: 3, week: '1', section: 'workshop', copy: 'tutor' } },
    )
    const booklets = groupBooklets(files)
    expect(booklets).toHaveLength(2)
    const cls = booklets.find((b) => b.section === 'class')
    expect(cls?.title).toBe('[1.1] Thermochemistry · Class booklet')
    expect(
      Object.fromEntries(Object.entries(cls?.copies ?? {}).map(([k, f]) => [k, f?.id])),
    ).toEqual({ blank: 'f0', homework: 'f1', tutor: 'f2', mine: 'f3' })
    const ws = booklets.find((b) => b.section === 'workshop')
    expect(ws?.copies.tutor?.id).toBe('scan')
    expect(ws?.copies.mine?.id).toBe('f5')
  })
})
