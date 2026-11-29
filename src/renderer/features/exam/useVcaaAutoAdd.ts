import { useEffect } from 'react'
import type { Source } from '@shared/models'
import { useToast } from '@/design/Toast'
import { useSharedStatus } from '@/features/shared/useSharedStatus'
import { db } from '@/lib/api'
import { call } from '@/lib/ipc'
import { useSetting } from '@/lib/settings'
import { syncPapers } from '../paper/data'

/** Once per launch; a failed run tries again next time the status changes. */
let ran = false

/** Turns exam files in the library into papers for every subject at once. */
export async function syncAllPapers(): Promise<number> {
  const [subjects, sources, papers] = await Promise.all([
    db.list('subjects'),
    db.list('sources') as Promise<Source[]>,
    db.list('papers'),
  ])
  let made = 0
  for (const subject of subjects) made += await syncPapers(subject, sources, papers)
  return made
}

/**
 * When signed in to the shared library, adds every official VCAA exam and report for the
 * student's subjects to their library and pairs them into papers, so they are ready to sit
 * without a tap (D-062). Turned off with the 'vcaa.autoAdd' setting.
 */
export function useVcaaAutoAdd(): void {
  const toast = useToast()
  const shared = useSharedStatus()
  const [enabled, , loaded] = useSetting<boolean>('vcaa.autoAdd', true)
  const on = enabled && loaded
  const ready = Boolean(shared.data?.signedIn && shared.data.profile)
  useEffect(() => {
    if (!on || !ready || ran) return
    ran = true
    void (async () => {
      try {
        const { count } = await call('vcaa:autoAdd')
        const made = await syncAllPapers()
        if (count > 0 || made > 0) {
          toast({
            title: `Added ${made || count} VCAA ${(made || count) === 1 ? 'paper' : 'papers'}`,
            description: 'Past exams and examiner reports for your subjects are on the Exam page.',
            tone: 'success',
          })
        }
      } catch {
        ran = false
      }
    })()
  }, [on, ready, toast])
}
