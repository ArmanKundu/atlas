import { useState } from 'react'
import { CloudDownload, Folder, FolderPlus, HardDrive, RefreshCw, Unlink } from 'lucide-react'
import type { FolderLinkStatus } from '@shared/folder-links'
import { Button, IconButton } from '@/design/Button'
import { Badge, Select } from '@/design/Form'
import { Card } from '@/design/Page'
import { ErrorState } from '@/design/States'
import { useToast } from '@/design/Toast'
import { changed, useAction, useLive } from '@/lib/api'
import { useSubjects } from '@/lib/app-state'
import { call } from '@/lib/ipc'

const SHARED = ''

function counts(link: FolderLinkStatus): string {
  const parts = [`${link.imported} ${link.imported === 1 ? 'file' : 'files'} in Atlas`]
  if (link.onlineOnly) parts.push(`${link.onlineOnly} online only`)
  if (link.gone) parts.push(`${link.gone} deleted from the folder`)
  return parts.join(' · ')
}

/**
 * Folders linked to the library, typically a Google Drive folder friends share. Atlas watches
 * each one through Google Drive for desktop's synced copy, so there is no Google sign-in here.
 */
export function LinkedFolders({ subjectId }: { subjectId?: string | null }) {
  const subjects = useSubjects()
  const toast = useToast()
  const links = useLive(['folders'], () => call('folders:list'))
  const [target, setTarget] = useState<string>(subjectId ?? SHARED)
  const [driveMissing, setDriveMissing] = useState(false)

  const link = useAction(async () => {
    const picked = await call('folders:pick')
    setDriveMissing(!picked.driveFound)
    if (!picked.path) return
    const status = await call('folders:link', { path: picked.path, subjectId: target || null })
    changed('folders', 'sources')
    toast({
      title: `Linked ${status.name}`,
      description: status.onlineOnly
        ? `${status.imported} imported. ${status.onlineOnly === 1 ? '1 file is' : `${status.onlineOnly} files are`} online only: download to add ${status.onlineOnly === 1 ? 'it' : 'them'}.`
        : `${status.imported} ${status.imported === 1 ? 'file' : 'files'} imported. New ones show up as they arrive.`,
      tone: 'success',
    })
  })
  const unlink = useAction(async (id: string) => {
    await call('folders:unlink', { id })
    changed('folders', 'sources')
  })
  const sync = useAction(async (id: string) => {
    await call('folders:sync', { id })
    changed('folders', 'sources')
  })
  const download = useAction(async (id: string) => {
    const result = await call('folders:download', { id })
    changed('folders', 'sources')
    toast({
      title: `Downloaded ${result.downloaded} ${result.downloaded === 1 ? 'file' : 'files'}`,
      description: result.failed
        ? `${result.failed} did not download. Check Google Drive for desktop is online.`
        : undefined,
    })
  })
  const setSubject = useAction(async (id: string, value: string) => {
    await call('folders:setSubject', { id, subjectId: value || null })
    changed('folders')
  })

  const error = link.error ?? unlink.error ?? sync.error ?? download.error ?? setSubject.error
  const rows = links.data ?? []
  const subjectSelect = (value: string, onChange: (value: string) => void, label: string) => (
    <Select
      aria-label={label}
      className="h-8 w-[180px] text-2xs"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value={SHARED}>Shared library</option>
      {subjects.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </Select>
  )

  return (
    <div className="flex flex-col gap-3">
      {rows.length ? (
        <Card>
          <ul>
            {rows.map((row) => (
              <li
                key={row.id}
                data-testid="linked-folder"
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-b-0"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sunken text-ink-2">
                  {row.drive ? (
                    <HardDrive className="size-4" aria-hidden />
                  ) : (
                    <Folder className="size-4" aria-hidden />
                  )}
                </span>
                <div className="min-w-0 flex-1 basis-[220px]">
                  <p className="flex items-center gap-2 font-medium text-ink">
                    <span className="truncate">{row.name}</span>
                    {row.syncing ? <Badge>Syncing…</Badge> : null}
                    {!row.reachable && !row.syncing ? (
                      <Badge tone="warn">Cannot reach</Badge>
                    ) : null}
                  </p>
                  <p className="truncate text-2xs text-ink-3" title={row.path}>
                    {row.place}
                  </p>
                  <p className="text-2xs text-ink-2">
                    {row.error && !row.reachable ? row.error : counts(row)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {subjectSelect(
                    row.subjectId ?? SHARED,
                    (value) => void setSubject.run(row.id, value),
                    `Where files from ${row.name} go`,
                  )}
                  {row.onlineOnly ? (
                    <Button
                      size="sm"
                      disabled={download.pending}
                      onClick={() => void download.run(row.id)}
                      icon={<CloudDownload className="size-3.5" aria-hidden />}
                    >
                      {download.pending ? 'Downloading…' : `Download ${row.onlineOnly}`}
                    </Button>
                  ) : null}
                  <IconButton
                    label="Check for new files"
                    size="sm"
                    disabled={row.syncing}
                    onClick={() => void sync.run(row.id)}
                  >
                    <RefreshCw className="size-3.5" aria-hidden />
                  </IconButton>
                  <IconButton
                    label={`Unlink ${row.name}`}
                    size="sm"
                    onClick={() => void unlink.run(row.id)}
                  >
                    <Unlink className="size-3.5" aria-hidden />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {subjectSelect(target, setTarget, 'Where files from the new folder go')}
        <Button
          variant={rows.length ? 'secondary' : 'primary'}
          disabled={link.pending}
          onClick={() => void link.run()}
          icon={<FolderPlus className="size-3.5" aria-hidden />}
        >
          {link.pending ? 'Linking…' : 'Link a folder'}
        </Button>
      </div>
      {error ? <ErrorState title="That did not work">{error}</ErrorState> : null}

      <div className="rounded-lg bg-sunken px-4 py-3 text-2xs text-ink-2">
        <p className="font-medium text-ink">Sharing notes through Google Drive</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4">
          <li>
            Install Google Drive for desktop and sign in there
            {driveMissing ? ' (Atlas could not find it on this Mac)' : ''}.
          </li>
          <li>
            For a folder a friend shared with you, add a shortcut to it in My Drive so Drive for
            desktop keeps a copy on this computer.
          </li>
          <li>Link that folder here. New PDFs and notes appear in Atlas as they arrive.</li>
        </ol>
        <p className="mt-1.5">
          Atlas never signs in to Google. Removing a file in Atlas leaves it in Drive; a file
          deleted in Drive stays in Atlas, marked as deleted.
        </p>
      </div>
    </div>
  )
}
