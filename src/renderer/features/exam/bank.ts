import { useMemo } from 'react'
import type { Paper, Question } from '@shared/models'
import { subjectKeyFor } from '@shared/papers'
import type { BankQuestion } from '@shared/vcaa'
import { useLive } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { call } from '@/lib/ipc'

/** The shared question bank for a subject (cached in the main process for ten minutes). */
export function useBank(subjectKey: string | null) {
  return useLive(
    ['vcaa-questions'],
    async () => (subjectKey ? call('vcaa:questions', { subjectKey }) : null),
    [subjectKey],
  )
}

/** The shared bank's copy of a question on an official paper, from a list of bank questions. */
export function findBankQuestion(
  bank: readonly BankQuestion[] | undefined,
  paper: Pick<Paper, 'year' | 'sitting' | 'exam'>,
  question: Pick<Question, 'number' | 'section'>,
): BankQuestion | null {
  if (!bank || !paper.year || !question.number) return null
  const sitting = paper.sitting === 'nht' ? 'nht' : 'main'
  const section = (question.section ?? '').toUpperCase()
  return (
    bank.find(
      (q) =>
        q.year === paper.year &&
        q.sitting === sitting &&
        ((paper.exam ?? null) === null ||
          (q.examNo ?? null) === null ||
          String(q.examNo) === paper.exam) &&
        q.section.toUpperCase() === section &&
        q.number === question.number,
    ) ?? null
  )
}

/** The shared bank's copy of a question on an official paper, if the bank has it. */
export function useBankQuestion(paper: Paper, question: Question): BankQuestion | null {
  const subjects = useSubjects()
  const subject = subjects.find((s) => s.id === paper.subjectId)
  const bank = useBank(subject ? subjectKeyFor(subject.name) : null)
  return useMemo(
    () => findBankQuestion(bank.data?.questions, paper, question),
    [bank.data, paper, question],
  )
}

/** Saves AI writing to the shared bank for everyone; failures stay quiet (the local copy is kept). */
export async function shareBankAi(
  q: BankQuestion | null,
  field: 'options_md' | 'model_md',
  text: string,
): Promise<void> {
  if (!q) return
  await call('vcaa:fillAi', { id: q.id, field, text }).catch(() => undefined)
}
