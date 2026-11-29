import { Folder, HardDrive, Save } from 'lucide-react'
import type { FolderLinkStatus } from '@shared/folder-links'
import { Button } from '@/design/Button'
import { Dialog } from '@/design/Dialog'

/** Asks where an annotated copy goes: back into a linked (Drive) folder, or anywhere else. */
export function SaveCopyDialog({
  open,
  onOpenChange,
  name,
  folders,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  name: string
  folders: FolderLinkStatus[]
  onPick: (linkId: string | null) => void
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Save annotated copy"
      description={name}
      width={440}
      footer={
        <Button onClick={() => onPick(null)} icon={<Save className="size-3.5" aria-hidden />}>
          Somewhere else…
        </Button>
      }
    >
      <ul className="flex flex-col gap-2">
        {folders.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              onClick={() => onPick(f.id)}
              className="flex w-full items-center gap-3 rounded-lg p-3 text-left ring-1 ring-line ring-inset hover:bg-sunken"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sunken text-ink-2">
                {f.drive ? (
                  <HardDrive className="size-4" aria-hidden />
                ) : (
                  <Folder className="size-4" aria-hidden />
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">Save to {f.name}</span>
                <span className="block truncate text-2xs text-ink-3">
                  {f.drive ? 'Uploads to Google Drive for your friends · ' : ''}
                  {f.place}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
