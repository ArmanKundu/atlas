import { Clock, Flame } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Difficulty } from '@shared/house-style'
import type { Region } from '@shared/models'
import {
  answerSpace,
  mcAnswer,
  parseExam,
  splitSolutions,
  type ExamChunk,
  type ParsedExam,
} from '@shared/exam-format'
import { sectionLabel, type ExamFormat } from '@shared/vcaa-format'
import { Markdown } from '@/design/Markdown'
import { RegionImage } from '@/features/questions/RegionImage'
import { ExamQr } from './ExamQr'
import atlasMark from './atlas-mark.png?inline'

export interface ExamPaperProps {
  title: string
  bodyMd: string
  subjectName: string
  /** Subject kind: decides lines (sciences, essays) or blank working space (maths). */
  kind: string
  minutes: number
  /** Subject colour name, used for the band down the cover. */
  colour?: string
  /** A solutions booklet has a cover but no answer space. */
  solutions?: boolean
  /** The official paper this practice exam copies: cover, books, instructions and sections. */
  format?: ExamFormat | null
  /** The exam's phone page: a QR code to it goes on the cover. */
  qrUrl?: string | null
  /** The student's name, printed on the cover. */
  studentName?: string | null
  /** With solutions: the question paper, so each question prints with its solution under it. */
  paperMd?: string | null
}

/** Answer space kind for a format: maths working lines, essay pages or ruled lines. */
function answerKind(format: ExamFormat | null | undefined, kind: string): string {
  if (!format) return kind
  return format.answers === 'working' ? 'maths' : format.answers === 'essay' ? 'essay' : 'science'
}

const STRIP = '#3b3838'

/** The cover band of each subject's current written examination, sampled from the 2025 papers. */
const SUBJECT_BAND: Record<string, string> = {
  Accounting: '#62c5c7',
  Biology: '#6db33f',
  Chemistry: '#ef3351',
  English: '#583788',
  'General Mathematics': '#5d64ab',
  'Mathematical Methods': '#d97786',
  'Specialist Mathematics': '#737d8b',
}
/** The small "Made with Atlas" mark at the foot of each page. */
const MARGIN_INK = '#8a8a8a'

const HEAT: Record<Difficulty, { count: number; colour: string }> = {
  easy: { count: 1, colour: '#419b6d' },
  medium: { count: 2, colour: '#f08300' },
  hard: { count: 3, colour: '#b93d3f' },
}

/**
 * A past question as it was printed: each of its boxes cropped from the original paper, with the
 * old "Question n (m marks)" line trimmed off the top because the practice paper numbers it anew.
 */
function CropBlock({ code }: { code: string }) {
  const crop = useMemo(() => {
    try {
      const parsed = JSON.parse(code) as { sourceId?: string; regions?: Region[] }
      if (!parsed.sourceId || !parsed.regions?.length) return null
      const [first, ...rest] = parsed.regions
      const trim = first && first.h > 0.06 ? 0.021 : 0
      const regions = first ? [{ ...first, y: first.y + trim, h: first.h - trim }, ...rest] : rest
      return { sourceId: parsed.sourceId, regions }
    } catch {
      return null
    }
  }, [code])
  if (!crop) return null
  return (
    <RegionImage
      className="exam-crop"
      sourceId={crop.sourceId}
      regions={crop.regions}
      width={760}
    />
  )
}

const EXAM_BLOCKS = { crop: (code: string) => <CropBlock code={code} /> }

/** One to three flames on the right of a question heading: how hard the question is. */
function Heat({ difficulty }: { difficulty: Difficulty }) {
  const { count, colour } = HEAT[difficulty]
  return (
    <span className="exam-heat" title={`Difficulty: ${difficulty}`}>
      {Array.from({ length: count }, (_, i) => (
        <Flame key={i} className="size-[4mm]" style={{ color: colour, fill: colour }} aria-hidden />
      ))}
      <span className="sr-only">{difficulty}</span>
    </span>
  )
}

function duration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return (
    [h ? `${h} hour${h === 1 ? '' : 's'}` : '', m ? `${m} minutes` : '']
      .filter(Boolean)
      .join(' ') || '0 minutes'
  )
}

function AnswerSpace({ marks, kind }: { marks: number; kind: string }) {
  const space = answerSpace(marks, kind)
  if (space.count === 0) return null
  if (space.type === 'blank')
    return <div className="exam-blank" style={{ height: `${space.count * 8.5}mm` }} aria-hidden />
  return (
    <div className="exam-lines" aria-hidden>
      {Array.from({ length: space.count }, (_, i) => (
        <div key={i} className="exam-line" />
      ))}
    </div>
  )
}

/**
 * A figure written straight after a part ("Sketch … on the axes below.", then a ```graph
 * block) belongs to that part: it is drawn above the part's answer space, not after it as
 * the next part's set-up.
 */
function attachFigures(chunks: ExamChunk[]): ExamChunk[] {
  const out: ExamChunk[] = []
  for (const chunk of chunks) {
    const prev = out[out.length - 1]
    const figureOnly = !chunk.label && chunk.marks === 0 && /^\s*```/.test(chunk.markdown)
    if (prev?.label && figureOnly && /```\s*$/.test(chunk.markdown.trim()))
      out[out.length - 1] = { ...prev, markdown: `${prev.markdown}\n\n${chunk.markdown}` }
    else out.push(chunk)
  }
  return out
}

/** A part answered on the figure it gives (axes, an Argand diagram) needs no lines. */
const ANSWERED_ON_FIGURE = /\b(sketch|plot|draw|shade)\b/i

function Part({ chunk, kind, space = true }: { chunk: ExamChunk; kind: string; space?: boolean }) {
  // A question's stem (its set-up, data and figures) stays on one page with the first part.
  if (!chunk.label && chunk.marks === 0)
    return chunk.markdown ? (
      <div className="exam-stem">
        <Markdown blocks={EXAM_BLOCKS}>{chunk.markdown}</Markdown>
      </div>
    ) : null
  // Sub-parts (i., ii.) sit indented under their letter, as on the real paper.
  const sub = chunk.label && /^[ivx]+\.$/.test(chunk.label) ? ' exam-part-sub' : ''
  return (
    <div className={chunk.label ? `exam-part${sub}` : 'exam-part exam-part-plain'}>
      {chunk.label ? <div className="exam-part-label">{chunk.label}</div> : null}
      <div className="exam-part-main">
        <div className="exam-part-row">
          <div className="exam-part-text">
            {chunk.markdown ? <Markdown blocks={EXAM_BLOCKS}>{chunk.markdown}</Markdown> : null}
          </div>
          <div className="exam-part-marks">
            {chunk.marks > 0 ? `${chunk.marks} mark${chunk.marks === 1 ? '' : 's'}` : ''}
          </div>
        </div>
        {space &&
        !chunk.markdown.includes('```crop') &&
        !(chunk.markdown.includes('```graph') && ANSWERED_ON_FIGURE.test(chunk.markdown)) ? (
          <AnswerSpace marks={chunk.marks} kind={kind} />
        ) : null}
      </div>
    </div>
  )
}

/** Student-number boxes and the processing label, as on an answer book's cover. */
function LabelBlock() {
  return (
    <>
      <div className="exam-label-box">
        SUPERVISOR TO ATTACH
        <br />
        PROCESSING LABEL HERE
      </div>
      <div className="exam-number">
        <div className="exam-number-boxes" aria-hidden>
          {[2, 3, 3, 1].map((count, group) => (
            <span key={group}>
              {Array.from({ length: count }, (_, i) => (
                <i key={i} />
              ))}
            </span>
          ))}
        </div>
        <div className="exam-number-caption">
          <span>
            Write your <b>student number</b> in the boxes above.
          </span>
          <b>Letter</b>
        </div>
      </div>
    </>
  )
}

/**
 * The separate Answer Book of a paper whose questions sit in a Question Book or Task Book
 * (Accounting, English): its own cover, then lined space for each question part or essay.
 */
function AnswerBook({
  format,
  exam,
  subject,
  date,
  colour,
}: {
  format: ExamFormat
  exam: ParsedExam
  subject: string
  date: string
  colour: string
}) {
  const kind = answerKind(format, 'other')
  return (
    <>
      <section className="exam-cover exam-cover-answer">
        <div className="exam-cover-band" style={{ background: colour }} aria-hidden />
        <LabelBlock />
        <div className="exam-cover-body">
          <h1>{subject}</h1>
          <p className="exam-book">{format.answerBookName}</p>
          <p className="exam-date">VCE Practice Examination – {date}</p>
          <hr />
          <h3>Instructions</h3>
          <ul>
            <li>Write your student number in the boxes above.</li>
            <li>Write your responses in English.</li>
            {format.answers === 'essay' ? (
              <li>
                Write each response in the part of this book for its section, and indicate the text,
                topic or Framework of Ideas you have chosen at the start.
              </li>
            ) : (
              <li>Write each answer in the space provided for that question and part.</li>
            )}
          </ul>
        </div>
        <p className="exam-cover-foot">Atlas practice exam · not a VCAA examination</p>
      </section>
      {exam.sections.map((section, i) => (
        <section key={i} className="exam-section">
          {format.answers === 'essay' ? (
            <>
              <h2 className="exam-section-title">
                <b>
                  {(format.sections[i] && sectionLabel(format.sections[i])) || `Section ${i + 1}`}
                </b>
                {format.sections[i]?.name ? ` – ${format.sections[i]?.name}` : ''}
              </h2>
              <p className="exam-answer-choice">
                Text, topic or framework chosen: <i />
              </p>
              <div className="exam-lines exam-lines-full" aria-hidden>
                {Array.from({ length: 84 }, (_, n) => (
                  <div key={n} className="exam-line" />
                ))}
              </div>
            </>
          ) : (
            section.questions.map((question, q) => (
              <div key={q} className="exam-question">
                <p className="exam-question-heading">
                  <b>{question.heading}</b>
                </p>
                {question.chunks
                  .filter((c) => c.marks > 0)
                  .map((chunk, c) => (
                    <div
                      key={c}
                      className={chunk.label ? 'exam-part' : 'exam-part exam-part-plain'}
                    >
                      {chunk.label ? <div className="exam-part-label">{chunk.label}</div> : null}
                      <div className="exam-part-main">
                        <AnswerSpace marks={chunk.marks + 2} kind={kind} />
                      </div>
                    </div>
                  ))}
              </div>
            ))
          )}
          {i === exam.sections.length - 1 ? (
            <p className="exam-end">End of {format.answerBookName}</p>
          ) : null}
        </section>
      ))}
    </>
  )
}

/** Page furniture for the PDF: running headers, page numbers and the strip, which swaps sides. */
function printCss(header: string): string {
  const text = JSON.stringify(header)
  const head =
    'font: 9pt Arial, Helvetica, sans-serif; color: #000; vertical-align: bottom; padding-bottom: 1.5mm; border-bottom: 0.3mm solid #000; margin-bottom: 4.2mm;'
  // The solid strip down the outer edge, full height, with its words in white, as on the paper.
  const strip = (side: 'left' | 'right'): string =>
    `background: ${STRIP}; color: #fff; font: bold 11pt Arial, Helvetica, sans-serif; text-align: center; margin-${side === 'right' ? 'left' : 'right'}: 11.6mm;`
  const fill = (side: 'left' | 'right'): string =>
    `content: ""; background: ${STRIP}; margin-${side === 'right' ? 'left' : 'right'}: 11.6mm;`
  const corner = (side: 'left' | 'right'): string =>
    `content: ""; background: ${STRIP}; margin-${side === 'right' ? 'left' : 'right'}: 11.6mm;`
  // Atlas's own touch: its mark and name, small and grey, in the bottom inner corner.
  // Page-margin images print at their own size, so the mark is wrapped in a 3.6 mm SVG.
  const icon = `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="3.6mm" height="3.6mm" viewBox="0 0 64 64"><image width="64" height="64" xlink:href="${atlasMark}"/></svg>`,
  )}`
  const made = `content: url("${icon}") "  Made with Atlas"; font: 7pt Arial, Helvetica, sans-serif; color: ${MARGIN_INK}; vertical-align: middle;`
  return `@media print {
  @page { size: A4; margin: 19.5mm 12.4mm 15mm 29.6mm; }
  @page :left {
    margin: 19.5mm 29.6mm 15mm 12.4mm;
    @top-left { content: "Page " counter(page) " of " counter(pages); ${head} }
    @top-center { content: ""; ${head} }
    @top-right { content: ${text}; ${head} }
    @right-middle { content: "Do not write in this area."; writing-mode: vertical-rl; ${strip('right')} }
    @right-top { ${fill('right')} }
    @right-bottom { ${fill('right')} }
    @top-right-corner { ${corner('right')} }
    @bottom-right-corner { ${corner('right')} }
    @bottom-left { ${made} text-align: left; }
  }
  @page :right {
    margin: 19.5mm 12.4mm 15mm 29.6mm;
    @top-left { content: ${text}; ${head} }
    @top-center { content: ""; ${head} }
    @top-right { content: "Page " counter(page) " of " counter(pages); ${head} }
    @left-middle { content: "Do not write in this area."; writing-mode: sideways-lr; ${strip('left')} }
    @left-top { ${fill('left')} }
    @left-bottom { ${fill('left')} }
    @top-left-corner { ${corner('left')} }
    @bottom-left-corner { ${corner('left')} }
    @bottom-right { ${made} text-align: right; }
  }
  @page :first {
    margin: 0;
    @top-left { content: none; border: 0; }
    @top-center { content: none; border: 0; }
    @top-right { content: none; border: 0; }
    @left-middle { content: none; background: none; }
    @left-top { content: none; background: none; }
    @left-bottom { content: none; background: none; }
    @top-left-corner { content: none; background: none; }
    @bottom-left-corner { content: none; background: none; }
    @bottom-right { content: none; }
  }
}`
}

/** Labels in a worked solution that get an icon, keyed by how the line starts. */
const SOLUTION_KEYS: [RegExp, string][] = [
  [/^trigger\b/i, 'trigger'],
  [/^solve\b|^working\b/i, 'solve'],
  [/^allowable variations?\b/i, 'allow'],
  [/^common (errors?|mistakes?)\b/i, 'errors'],
  [/^cas\b|^tech\b|^calculator\b/i, 'cas'],
  [/^answer\b|^final answer\b/i, 'answer'],
  [/^examiner/i, 'examiner'],
]

/**
 * A worked solution in its outlined box, as tutors' homework solutions print it: the labels
 * (Trigger, Solve, Common errors, CAS …) each get a small icon so the parts are easy to find.
 */
function SolutionBox({
  markdown,
  answer,
  label,
}: {
  markdown: string
  answer?: string | null
  label?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    for (const strong of root.querySelectorAll('strong')) {
      const text = (strong.textContent ?? '').trim()
      const key = SOLUTION_KEYS.find(([re]) => re.test(text))?.[1]
      if (key && /:\s*$|^Trigger|^Solve/i.test(text)) strong.dataset.key = key
    }
  }, [markdown])
  return (
    <div className="exam-sol" ref={ref}>
      <div className="exam-sol-head">
        <span>{answer ? 'Answer' : label ? `Solution ${label}` : 'Solution'}</span>
        {answer ? <b className="exam-sol-letter">{answer}</b> : null}
      </div>
      {markdown.trim() ? (
        <Markdown blocks={EXAM_BLOCKS}>{markdown}</Markdown>
      ) : (
        <p className="exam-sol-missing">No solution was written for this question.</p>
      )}
    </div>
  )
}

/**
 * One question of the solutions booklet. A written question whose solution is split by part
 * ("**a.**", "**b.**") gets each part's working boxed straight under that part, as tutors'
 * homework solutions do; otherwise the whole solution is boxed under the question.
 */
function SolvedQuestion({
  chunks,
  solution,
  answer,
}: {
  chunks: ExamChunk[]
  solution: string
  answer: string | null
}) {
  const split = useMemo(() => (answer ? null : solutionParts(solution)), [solution, answer])
  // Empty axes are answer space on the paper; the guide draws the answer instead.
  chunks = chunks.map((c) => ({
    ...c,
    markdown: c.markdown.replace(/```graph\s*\{[^`]*"curves"\s*:\s*\[\s*\][^`]*```/g, '').trim(),
  }))
  const labels = chunks.map((c) => c.label).filter(Boolean)
  const perPart =
    split && labels.length > 0 && labels.every((l) => l && split.parts.has(l.toLowerCase()))
  if (!perPart || !split)
    return (
      <>
        {chunks.map((chunk, c) => (
          <Part key={c} chunk={chunk} kind="other" space={false} />
        ))}
        <SolutionBox markdown={answer ? withoutAnswerLine(solution) : solution} answer={answer} />
      </>
    )
  return (
    <>
      {chunks.map((chunk, c) => (
        <div key={c}>
          <Part chunk={chunk} kind="other" space={false} />
          {chunk.label ? (
            <SolutionBox
              markdown={split.parts.get(chunk.label.toLowerCase()) ?? ''}
              label={chunk.label.replace(/\.$/, '')}
            />
          ) : null}
        </div>
      ))}
      {split.lead ? <SolutionBox markdown={split.lead} /> : null}
    </>
  )
}

/**
 * The solutions booklet laid out like the paper: each section, each question with its flames,
 * stem and parts as printed (no answer space), and the worked solution boxed under it. A
 * multiple-choice section opens with an answer key.
 */
function SolutionsBook({
  paper,
  solutionsMd,
  sectionName,
  sectionRest,
  isMc,
}: {
  paper: ParsedExam
  solutionsMd: string
  sectionName: (full: string, index: number) => string
  sectionRest: (full: string, index: number) => string
  isMc: (index: number, fallback: boolean) => boolean
}) {
  const solved = useMemo(() => splitSolutions(solutionsMd), [solutionsMd])
  const flat = solved.sections.flatMap((s) => s.questions)
  const aligned = solved.sections.length === paper.sections.length
  const starts = paper.sections.reduce<number[]>(
    (acc, _sec, i) => [...acc, (acc[i - 1] ?? 0) + (paper.sections[i - 1]?.questions.length ?? 0)],
    [],
  )
  const solutionFor = (i: number, q: number, n: number): string =>
    (aligned ? solved.sections[i]?.questions[q] : flat[n]) ?? ''
  return (
    <>
      {paper.sections.map((section, i) => {
        const mc = isMc(i, section.multipleChoice)
        const named = sectionName(section.title, i)
        const rest = sectionRest(section.title, i)
        const start = starts[i] ?? 0
        const key = mc
          ? section.questions.map((_q, q) => mcAnswer(solutionFor(i, q, start + q)))
          : []
        return (
          <section key={i} className="exam-section exam-solutions-book">
            {named || rest ? (
              <h2 className="exam-section-title">
                {named ? <b>{named}</b> : null}
                {named && rest ? ' – ' : ''}
                {rest}
              </h2>
            ) : null}
            <hr className="exam-rule" />
            {mc && key.some(Boolean) ? (
              <div className="exam-key">
                <p className="exam-key-title">Answer key</p>
                <div className="exam-key-grid">
                  {key.map((letter, q) => (
                    <span key={q}>
                      <i>{q + 1}</i>
                      <b>{letter ?? '–'}</b>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            {section.questions.map((question, q) => (
              <div key={q} className="exam-question exam-question-solved">
                <p className="exam-question-heading">
                  <b>{question.heading}</b>
                  {mc ? null : ` (${question.marks} mark${question.marks === 1 ? '' : 's'})`}
                  {question.difficulty ? <Heat difficulty={question.difficulty} /> : null}
                </p>
                <SolvedQuestion
                  chunks={attachFigures(question.chunks)}
                  solution={solutionFor(i, q, start + q)}
                  answer={key[q] ?? null}
                />
              </div>
            ))}
          </section>
        )
      })}
    </>
  )
}

const PART_START = /^\s*\*\*\(?([a-h]|[ivx]{1,4})[.)]\*\*\s*/

/** A written question's solution split by its part labels ("**a.**"), keyed "a.", "b." … */
function solutionParts(markdown: string): { lead: string; parts: Map<string, string> } {
  const parts = new Map<string, string>()
  let lead: string[] = []
  let key: string | null = null
  let buffer: string[] = []
  const flush = (): void => {
    if (key) parts.set(key, buffer.join('\n').trim())
    else lead = buffer
    buffer = []
  }
  for (const line of markdown.split('\n')) {
    const match = PART_START.exec(line)
    if (match?.[1]) {
      flush()
      key = `${match[1]}.`
      buffer = [line.slice(match[0].length)]
    } else buffer.push(line)
  }
  flush()
  return { lead: lead.join('\n').trim(), parts }
}

/** A multiple-choice solution without its leading answer line (the box shows the letter). */
function withoutAnswerLine(markdown: string): string {
  return markdown.replace(/^\s*\*\*\s*(?:[Aa]nswer:?\s*)?\(?[A-E]\)?[.):]?\s*\*\*\s*\n?/, '').trim()
}

/** The key to the solution icons and flames, on the solutions cover. */
function SolutionLegend() {
  const rows: [string, string, string][] = [
    ['trigger', 'Trigger:', 'the idea the question tests'],
    ['solve', 'Solve:', 'the working, with marks where earned'],
    ['allow', 'Allowable variations:', 'other answers that get full marks'],
    ['errors', 'Common errors:', 'mistakes and the marks they lose'],
    ['cas', 'CAS:', 'calculator steps that check the answer'],
    ['examiner', "Examiner's comment:", 'what a full-mark answer needed'],
  ]
  return (
    <div className="exam-sol exam-legend">
      <div className="exam-sol-head">
        <span>How to read this guide</span>
      </div>
      <ul>
        {rows.map(([key, label, text]) => (
          <li key={key}>
            <strong data-key={key}>{label}</strong> {text}
          </li>
        ))}
        <li>
          <Heat difficulty="easy" /> easy · <Heat difficulty="medium" /> medium ·{' '}
          <Heat difficulty="hard" /> hard
        </li>
      </ul>
    </div>
  )
}

/** About how long a section deserves, in proportion to its marks, rounded to 5 minutes. */
function sectionMinutes(minutes: number, marks: number, total: number): number {
  if (!total || !marks) return 0
  return Math.max(5, Math.round((minutes * marks) / total / 5) * 5)
}

/**
 * A Multiple-Choice Answer Sheet for papers that come with one: a grid of lettered ovals, one row
 * per question, to shade in pencil. Atlas's own design; it only follows the idea of the real sheet.
 */
function AnswerSheet({
  format,
  exam,
  subject,
  examLabel,
  name = '',
}: {
  format: ExamFormat
  exam: ParsedExam
  subject: string
  examLabel: string
  name?: string
}) {
  if (!format.supplied.includes('Multiple-Choice Answer Sheet')) return null
  const index = exam.sections.findIndex((s, i) =>
    format.sections[i] ? format.sections[i].kind === 'mc' : s.multipleChoice,
  )
  const count = exam.sections[index]?.questions.length ?? 0
  if (!count) return null
  const letters = 'ABCDE'.slice(0, format.mcOptions).split('')
  const columns = count > 20 ? 2 : 1
  const perColumn = Math.ceil(count / columns)
  return (
    <section className="exam-section exam-sheet-page">
      <h2 className="exam-section-title">
        <b>Multiple-Choice Answer Sheet</b>
      </h2>
      <p className="exam-sheet-sub">
        {[subject, examLabel].filter(Boolean).join(' ')} · VCE Practice Examination
      </p>
      <div className="exam-sheet-name">
        <span>Student name</span>
        <i>{name}</i>
        <span>Student number</span>
        <i />
      </div>
      <h3 className="exam-instructions-title">Instructions</h3>
      <div className="exam-instructions">
        <ul>
          <li>Use a pencil for all entries.</li>
          <li>
            Shade the oval for the response that is correct or that best answers the question. If
            you make a mistake, erase it completely.
          </li>
          <li>A correct answer scores 1; an incorrect answer scores 0.</li>
          <li>No marks will be given if more than one answer is shaded for any question.</li>
        </ul>
      </div>
      <div className="exam-sheet-grid" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
        {Array.from({ length: columns }, (_, c) => (
          <div key={c}>
            {Array.from({ length: Math.min(perColumn, count - c * perColumn) }, (_, r) => {
              const n = c * perColumn + r + 1
              return (
                <div key={n} className="exam-sheet-row">
                  <b>{n}</b>
                  {letters.map((l) => (
                    <span key={l} className="exam-oval">
                      {l}
                    </span>
                  ))}
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <p className="exam-end">End of Multiple-Choice Answer Sheet</p>
    </section>
  )
}

/**
 * A practice paper in the layout of a current written examination: a cover with the label box,
 * student-number boxes and a contents list; a running header with page numbers; left-aligned
 * section headings with instructions and a rule; parts with marks in a right-hand column and
 * ruled answer lines; and a "Do not write in this area" strip on the outer edge of every page.
 * Given a format (src/shared/vcaa-format.ts) it follows that paper exactly: its books, times,
 * materials, section names and instructions, area headings, end lines, assessment criteria and a
 * separate Answer Book where the real paper has one. It never carries VCAA's crest, copyright line
 * or "Victorian Certificate of Education", and the cover says it is not an official examination.
 */
export function ExamPaper({
  title,
  bodyMd,
  subjectName,
  kind: subjectKind,
  minutes,
  colour,
  solutions = false,
  format = null,
  qrUrl = null,
  studentName = null,
  paperMd = null,
}: ExamPaperProps) {
  const exam = useMemo(() => parseExam(bodyMd), [bodyMd])
  const paper = useMemo(() => (paperMd ? parseExam(paperMd) : null), [paperMd])
  const paperRef = useRef<HTMLElement>(null)
  // Multiple-choice options ("**A.** text") get a hanging indent, as on the real paper: a line
  // that wraps lines up under the option's text, not under its letter.
  useLayoutEffect(() => {
    const root = paperRef.current
    if (!root) return
    for (const p of root.querySelectorAll<HTMLParagraphElement>('.exam-question p')) {
      const first = p.firstChild
      const isOption =
        first instanceof HTMLElement &&
        first.tagName === 'STRONG' &&
        /^\(?[A-E][.)]$/.test((first.textContent ?? '').trim())
      p.classList.toggle('exam-option', isOption)
      // The letter's column is the gap; spaces written after it would push the text further.
      const next = first?.nextSibling
      if (isOption && next?.nodeType === Node.TEXT_NODE && next.textContent)
        next.textContent = next.textContent.replace(/^[\s\u00a0\u2002-\u200b]+/, '')
    }
  }, [bodyMd, paperMd])
  const name = studentName?.trim() || ''
  const kind = answerKind(format, subjectKind)
  const now = new Date()
  const subject = format?.subject ?? (subjectName || title)
  const examLabel = format?.examLabel ?? ''
  // As on the real running header ("2025 VCE Mathematical Methods Examination 1"), marked practice.
  const header = format
    ? `${now.getFullYear()} VCE ${[subject, examLabel].filter(Boolean).join(' ')} (practice)`
    : `${now.getFullYear()} Practice ${[subject, examLabel].filter(Boolean).join(' ')}`
  const date = now.toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const band =
    SUBJECT_BAND[format?.subject ?? subjectName] ??
    (colour ? `var(--atlas-subject-${colour})` : STRIP)
  /** Questions sit in a separate book from the answers (Question Book, Task Book). */
  const separate = format?.book === 'question' && !solutions
  const mcBook = format?.book === 'mc'
  const bookName = solutions
    ? 'Solutions and Marking Guide'
    : (format?.bookName ?? 'Question and Answer Book')
  const sectionFormat = (i: number) => format?.sections[i] ?? null
  const sectionName = (full: string, index: number): string => {
    const f = sectionFormat(index)
    if (f) return sectionLabel(f)
    return /^section\s+\w+/i.exec(full)?.[0] ?? `Section ${String.fromCharCode(65 + index)}`
  }
  const sectionRest = (full: string, index: number): string => {
    const f = sectionFormat(index)
    if (f) return f.name
    return full.replace(/^section\s+\w+\s*[-–—:]?\s*/i, '')
  }
  const isMc = (index: number, fallback: boolean): boolean => {
    const f = sectionFormat(index)
    return f ? f.kind === 'mc' : fallback
  }
  /** Essay tasks carry no marks in their heading; the format knows them (English: 20 each). */
  const marksOf = (i: number): number => {
    const parsed = exam.sections[i]?.marks ?? 0
    const f = sectionFormat(i)
    return f?.kind === 'essay' && parsed <= (exam.sections[i]?.questions.length ?? 0)
      ? f.marks
      : parsed
  }
  const contentsLine = (i: number): string => {
    const section = exam.sections[i]
    if (!section) return ''
    const n = section.questions.length
    const marks = marksOf(i)
    const what = `${n} question${n === 1 ? '' : 's'}, ${marks} mark${marks === 1 ? '' : 's'}`
    const name = sectionName(section.title, i)
    return name ? `${name} (${what})` : `${n} question${n === 1 ? '' : 's'} (${marks} marks)`
  }
  const endLine = (i: number): string => {
    if (i < exam.sections.length - 1) {
      const name = sectionName(exam.sections[i]?.title ?? '', i)
      return name ? `End of ${name}` : ''
    }
    if (format?.criteria.length) return ''
    return `End of ${format?.bookName ?? 'Question and Answer Book'}`
  }
  const approved = format
    ? format.approved
    : [
        subjectKind === 'essay' || subjectKind === 'language'
          ? 'An English and/or bilingual printed dictionary'
          : subjectKind === 'maths'
            ? 'One scientific calculator, unless this is a technology-free paper'
            : 'One scientific calculator',
      ]
  const supplied = format ? format.supplied : ['Question and Answer Book']
  const instructions = format
    ? format.book === 'question'
      ? [
          `Answer all questions in the ${format.answerBookName ?? 'Answer Book'}.`,
          'Write your responses in English.',
        ]
      : supplied.includes('Multiple-Choice Answer Sheet')
        ? [
            'Follow the instructions on your Multiple-Choice Answer Sheet.',
            ...(mcBook
              ? [`You may keep this ${format.bookName}.`]
              : [
                  'At the end of the examination, place your Multiple-Choice Answer Sheet inside the front cover of this book.',
                ]),
          ]
        : []
    : [
        'Answer all questions in the spaces provided in this book.',
        'Write your responses in English.',
      ]

  return (
    <article className="exam-paper" ref={paperRef}>
      <style>{printCss(header)}</style>
      <div className="exam-band" aria-hidden>
        <span>Do not write in this area.</span>
      </div>

      <section className="exam-cover">
        <div className="exam-cover-band" style={{ background: band }} aria-hidden />
        {separate || mcBook || solutions ? null : <LabelBlock />}
        {qrUrl ? (
          <div
            className={
              separate || mcBook || solutions
                ? 'exam-qr-card exam-qr-card-right'
                : 'exam-qr-card exam-qr-card-left'
            }
          >
            <ExamQr url={qrUrl} size="28mm" />
            <div className="exam-qr-text">
              <em>Worked solutions</em>
              <b>{solutions ? 'This guide, online' : 'Check your answers'}</b>
              <span>
                Scan with your phone or iPad camera after the exam. The worked solutions, marking
                guide and this paper open in your browser.
              </span>
              <small>{qrUrl.replace(/^https?:\/\//, '').replace(/#.*$/, '')}</small>
            </div>
          </div>
        ) : null}

        <div
          className={
            separate || mcBook || solutions
              ? `exam-cover-body exam-cover-body-high${qrUrl ? ' exam-cover-body-qr' : ''}`
              : 'exam-cover-body'
          }
        >
          <h1>{subject}</h1>
          {examLabel ? <p className="exam-book">{examLabel}</p> : null}
          <p className="exam-book">{bookName}</p>
          <p className="exam-date">
            {format ? 'VCE Practice Examination' : 'Practice Examination'} – {date}
          </p>
          <div className="exam-student">
            <span>Student name</span>
            <b />
          </div>
          <hr />
          {solutions ? (
            <>
              <p>
                Answers, marking points and examiners&rsquo; comments for the practice paper of the
                same name. Marks are shown as (1M) for method and (1A) for answer.
              </p>
              <SolutionLegend />
            </>
          ) : (
            <>
              <ul>
                <li>
                  Reading time is <b>15 minutes</b>
                </li>
                <li>
                  Writing time is <b>{duration(minutes)}</b>
                </li>
              </ul>
              {approved.length ? (
                <>
                  <h3>Approved materials</h3>
                  <ul>
                    {approved.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              <h3>Materials supplied</h3>
              <ul>
                {supplied.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              {instructions.length ? (
                <>
                  <h3>Instructions</h3>
                  <ul>
                    {instructions.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {format?.coverNotes.map((note) => (
                <div key={note} className="exam-cover-note">
                  <Markdown>{note}</Markdown>
                </div>
              ))}
              <p>
                Students are <b>not</b> permitted to bring mobile phones and/or any unauthorised
                electronic devices into the examination room.
              </p>
              {exam.structured ? (
                <>
                  <hr />
                  <div className="exam-contents-head">
                    <b>Contents</b>
                    <span>marks</span>
                  </div>
                  {exam.sections.map((_section, i) => (
                    <div key={i} className="exam-contents-row">
                      <span>{contentsLine(i)}</span>
                      <i />
                      <span>{marksOf(i)}</span>
                    </div>
                  ))}
                  {format?.criteria.length ? (
                    <div className="exam-contents-row">
                      <span>Assessment criteria</span>
                      <i />
                      <span />
                    </div>
                  ) : null}
                </>
              ) : null}
            </>
          )}
        </div>
        <p className="exam-cover-foot">
          {format
            ? 'Atlas practice exam · not a VCAA examination'
            : `${title}. A practice paper made in Atlas. Not an official examination.`}
        </p>
        <div className="exam-cover-mark" aria-hidden>
          <img src={atlasMark} alt="" />
          <span>Made with Atlas</span>
        </div>
      </section>

      {exam.structured && !solutions ? (
        exam.sections.map((section, i) => {
          const mc = isMc(i, section.multipleChoice)
          const named = sectionName(section.title, i)
          const rest = sectionRest(section.title, i)
          const formatted = sectionFormat(i)
          return (
            <section key={i} className="exam-section">
              {named ? (
                <h2 className="exam-section-title">
                  <b>{named}</b>
                  {rest ? ` – ${rest}` : ''}
                </h2>
              ) : null}
              {exam.sections.length > 1 && formatted?.kind !== 'essay' ? (
                <p className="exam-section-time">
                  <Clock className="size-[3.4mm]" aria-hidden />
                  {marksOf(i)} marks · about{' '}
                  {sectionMinutes(minutes, marksOf(i), exam.totalMarks || 1)} minutes
                </p>
              ) : null}
              <h3 className="exam-instructions-title">Instructions</h3>
              <div className="exam-instructions">
                {formatted ? (
                  <ul>
                    {formatted.instructions.map((line) => (
                      <li key={line}>
                        <Markdown>{line}</Markdown>
                      </li>
                    ))}
                  </ul>
                ) : section.instructions.trim() ? (
                  <Markdown>{section.instructions.trim()}</Markdown>
                ) : mc ? (
                  <ul>
                    <li>
                      Answer <b>all</b> questions.
                    </li>
                    <li>
                      Choose the response that is <b>correct</b> or that <b>best answers</b> the
                      question.
                    </li>
                    <li>A correct answer scores 1; an incorrect answer scores 0.</li>
                    <li>
                      Marks will <b>not</b> be deducted for incorrect answers.
                    </li>
                    <li>
                      No marks will be given if more than one answer is completed for any question.
                    </li>
                  </ul>
                ) : (
                  <ul>
                    <li>
                      Answer <b>all</b> questions in the spaces provided.
                    </li>
                    <li>Write your responses in English.</li>
                    {kind === 'maths' || kind === 'science' || kind === 'accounting' ? (
                      <li>
                        Show all working in your answers to numerical questions; no marks will be
                        given for an incorrect answer unless it is accompanied by details of the
                        working.
                      </li>
                    ) : null}
                  </ul>
                )}
              </div>
              <hr className="exam-rule" />
              {section.questions.map((question, q) => (
                <div key={q} className={mc ? 'exam-question exam-question-mc' : 'exam-question'}>
                  {question.area ? <h3 className="exam-area">{question.area}</h3> : null}
                  {/* Essay papers (English) have one task per section: no number, no flames. */}
                  {formatted?.kind === 'essay' ? null : (
                    <p className="exam-question-heading">
                      <b>{question.heading}</b>
                      {mc ? null : ` (${question.marks} mark${question.marks === 1 ? '' : 's'})`}
                      {question.difficulty ? <Heat difficulty={question.difficulty} /> : null}
                    </p>
                  )}
                  {attachFigures(question.chunks).map((chunk, c) => (
                    <Part key={c} chunk={chunk} kind={kind} space={!separate && !mc} />
                  ))}
                </div>
              ))}
              {endLine(i) ? <p className="exam-end">{endLine(i)}</p> : null}
              {i === exam.sections.length - 1 && format?.criteria.length ? (
                <div className="exam-criteria">
                  <h2 className="exam-section-title">
                    <b>Assessment criteria</b>
                  </h2>
                  <Markdown>{format.criteria.join('\n').replace(/\n(?=\*\*)/g, '\n\n')}</Markdown>
                  <p className="exam-end">End of {format.bookName}</p>
                </div>
              ) : null}
            </section>
          )
        })
      ) : solutions && paper?.structured ? (
        <SolutionsBook
          paper={paper}
          solutionsMd={bodyMd}
          sectionName={sectionName}
          sectionRest={sectionRest}
          isMc={isMc}
        />
      ) : (
        <section className="exam-section exam-solutions">
          <Markdown>{bodyMd.replace(/^#\s+.*$/m, '')}</Markdown>
        </section>
      )}
      {separate && format && exam.structured ? (
        <AnswerBook format={format} exam={exam} subject={subject} date={date} colour={band} />
      ) : null}
      {format && !solutions && exam.structured ? (
        <AnswerSheet
          format={format}
          exam={exam}
          subject={subject}
          examLabel={examLabel}
          name={name}
        />
      ) : null}
    </article>
  )
}
