import { useEffect, useState } from 'react'
import type { Subject } from '@shared/models'
import type { CourseTopics } from '@shared/vcaa'
import { changed } from '@/lib/api'
import { call } from '@/lib/ipc'

/** Subjects already tried this session, so a subject with no shared topics is not asked again. */
const tried = new Set<string>()

/**
 * Fills in a subject's topics from its VCAA study design (shared in Supabase) the first time it
 * is opened with none, when the student is signed in to the Shared library. Atlas also does this
 * at start-up; this covers a subject added since.
 */
export function useCourseTopics(
  subject: Subject | null,
  topicCount: number | undefined,
  signedIn: boolean,
): { loading: boolean; state: CourseTopics['state'] | null } {
  const [status, setStatus] = useState<{
    id: string
    loading: boolean
    state: CourseTopics['state'] | null
  } | null>(null)
  const id = subject?.id ?? ''
  useEffect(() => {
    if (!id || topicCount !== 0 || !signedIn || tried.has(id)) return
    tried.add(id)
    let live = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marks the request this effect starts
    setStatus({ id, loading: true, state: null })
    void call('vcaa:addTopics', { subjectId: id })
      .then((r) => {
        if (r.added) changed('topics')
        if (live) setStatus({ id, loading: false, state: r.state })
      })
      .catch(() => live && setStatus({ id, loading: false, state: 'unavailable' }))
    return () => {
      live = false
    }
  }, [id, topicCount, signedIn])
  const mine = status?.id === id ? status : null
  return { loading: mine?.loading ?? false, state: mine?.state ?? null }
}
