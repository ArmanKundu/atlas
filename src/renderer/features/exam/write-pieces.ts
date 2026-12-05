import type { Dispatch, SetStateAction } from 'react'
import type { PlacedQuestion, SplitSection } from '@shared/exam-compose'
import {
  batchPrompt,
  mergeBatches,
  outlinePrompt,
  parseOutline,
  planBatches,
  readBatch,
  type ExamBatch,
  type ExamOutline,
} from '@shared/exam-batches'
import type { ExamFormat, ExamSpec } from '@shared/vcaa-format'
import { call } from '@/lib/ipc'

export type PieceState = 'waiting' | 'writing' | 'done' | 'failed'

export interface Progress {
  stage: 'outline' | 'write' | 'save'
  startedAt: number
  pieces: { label: string; state: PieceState }[]
}

/** How many pieces are written at once: enough to be quick, few enough not to hit rate limits. */
const AT_ONCE = 4

/**
 * Writes the AI's share of a paper: a quick outline so every question tests something different,
 * then the pieces in parallel, each with its own solutions. A piece that fails is tried once more;
 * the paper is still made from the rest, and the missing pieces are named.
 */
export async function writeInPieces(
  format: ExamFormat,
  rest: ExamSpec,
  extra: string[],
  subjectId: string,
  setProgress: Dispatch<SetStateAction<Progress | null>>,
): Promise<{ sections: SplitSection[]; provider: string | null; missing: string[] }> {
  const batches = planBatches(format, rest)
  const startedAt = Date.now()
  const mark = (i: number, state: PieceState): void =>
    setProgress((p) =>
      p ? { ...p, pieces: p.pieces.map((x, n) => (n === i ? { ...x, state } : x)) } : p,
    )
  setProgress({
    stage: batches.length > 1 ? 'outline' : 'write',
    startedAt,
    pieces: batches.map((b) => ({ label: b.label, state: 'waiting' })),
  })

  let outline: ExamOutline = {}
  if (batches.length > 1) {
    try {
      const result = await call('ai:complete', {
        task: 'exam_outline',
        prompt: [outlinePrompt(format, rest), ...extra].join('\n'),
        subjectId,
      })
      outline = parseOutline(result.text)
    } catch {
      // Without an outline each piece is told which part of the course to draw on instead.
    }
  }
  setProgress((p) => (p ? { ...p, stage: 'write' } : p))

  const done: { batch: ExamBatch; questions: PlacedQuestion[] }[] = []
  const missing: string[] = []
  let provider: string | null = null
  let firstError: unknown = null
  const writeOne = async (i: number): Promise<void> => {
    const batch = batches[i]
    if (!batch) return
    mark(i, 'writing')
    const prompt = batchPrompt(format, rest, batch, batches, outline, extra)
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await call('ai:complete', { task: 'exam', prompt, subjectId })
        const questions = readBatch(result.text)
        if (questions.length) {
          done.push({ batch, questions: questions.slice(0, batch.questions) })
          provider ??= result.provider
          mark(i, 'done')
          return
        }
      } catch (error) {
        firstError ??= error
      }
    }
    missing.push(batch.label)
    mark(i, 'failed')
  }
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, batches.length) }, async () => {
      while (next < batches.length) await writeOne(next++)
    }),
  )
  if (!done.length) {
    if (firstError) throw firstError
    throw new Error('The AI did not write any questions. Try again.')
  }
  return { sections: mergeBatches(format, done), provider, missing }
}
