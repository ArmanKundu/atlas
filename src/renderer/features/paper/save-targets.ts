import type { FolderLinkStatus } from '@shared/folder-links'
import type { Source } from '@shared/models'
import { db } from '@/lib/api'
import { call } from '@/lib/ipc'

/**
 * Linked folders worth offering for a copy of this source: the folder it came from first, then
 * folders linked to its subject, then the Shared library's. Unreachable folders are left out.
 */
export async function foldersFor(sourceId: string): Promise<FolderLinkStatus[]> {
  const [links, source] = await Promise.all([
    call('folders:list'),
    db.get('sources', sourceId) as Promise<Source | null>,
  ])
  const rank = (l: FolderLinkStatus): number =>
    l.id === source?.linkId ? 0 : l.subjectId && l.subjectId === source?.subjectId ? 1 : 2
  return links
    .filter((l) => l.reachable)
    .filter((l) => rank(l) < 2 || l.subjectId === null)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 4)
}
