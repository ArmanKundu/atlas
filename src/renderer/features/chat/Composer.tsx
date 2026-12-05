import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { ArrowUp, FileText, Image as ImageIcon, Paperclip, Square, X } from 'lucide-react'
import type { ChatAttachment } from '@shared/models'
import { cn } from '@/lib/cn'
import { call } from '@/lib/ipc'

/** At most this many files on one message. */
export const MAX_ATTACHMENTS = 8

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.heic,.docx,.pptx,.txt,.md,.csv,image/*'

/** Copies dropped, pasted or picked files into the profile so the chat can keep them. */
async function stash(files: File[]): Promise<ChatAttachment[]> {
  const out: ChatAttachment[] = []
  for (const file of files) {
    const path = window.atlas.pathForFile(file) || null
    // A pasted screenshot has no file on disk: send its bytes instead.
    const bytes = path ? null : new Uint8Array(await file.arrayBuffer())
    const ext = file.type.split('/')[1] ?? 'png'
    const name = file.name || `Screenshot.${ext}`
    out.push(await call('ai:attach', { path, bytes, name }))
  }
  return out
}

export function AttachmentChip({
  attachment,
  onRemove,
}: {
  attachment: ChatAttachment
  onRemove?: () => void
}) {
  const image = attachment.mime.startsWith('image/')
  const Icon = image ? ImageIcon : FileText
  return (
    <span className="inline-flex max-w-56 items-center gap-1.5 rounded-lg bg-sunken py-1 pr-1.5 pl-2 text-2xs text-ink-2 ring-1 ring-line ring-inset">
      <Icon className="size-3.5 shrink-0 text-ink-3" aria-hidden />
      <span className="truncate">{attachment.name}</span>
      {onRemove ? (
        <button
          type="button"
          aria-label={`Remove ${attachment.name}`}
          onClick={onRemove}
          className="flex size-4 shrink-0 items-center justify-center rounded text-ink-3 hover:bg-active hover:text-ink"
        >
          <X className="size-3" aria-hidden />
        </button>
      ) : null}
    </span>
  )
}

/**
 * The message box: text, attached files (the paperclip, drag and drop, or paste) and send.
 * Used on the empty start screen and under an open chat.
 */
export function Composer({
  inputRef,
  draft,
  setDraft,
  attachments,
  setAttachments,
  placeholder,
  onSend,
  sending,
  streaming,
  onStop,
  picker,
  mic,
  onError,
}: {
  inputRef: RefObject<HTMLTextAreaElement>
  draft: string
  setDraft: (value: string) => void
  attachments: ChatAttachment[]
  setAttachments: (update: (list: ChatAttachment[]) => ChatAttachment[]) => void
  placeholder: string
  onSend: () => void
  sending: boolean
  streaming: boolean
  onStop: () => void
  picker: ReactNode
  mic: ReactNode
  onError: (message: string) => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [adding, setAdding] = useState(false)

  const add = (files: File[]): void => {
    if (!files.length) return
    const room = MAX_ATTACHMENTS - attachments.length
    if (room <= 0) {
      onError(`You can attach up to ${MAX_ATTACHMENTS} files to one message.`)
      return
    }
    setAdding(true)
    stash(files.slice(0, room))
      .then((added) => setAttachments((list) => [...list, ...added].slice(0, MAX_ATTACHMENTS)))
      .catch((error: unknown) =>
        onError(error instanceof Error ? error.message : 'That file could not be attached.'),
      )
      .finally(() => setAdding(false))
  }

  const canSend = (Boolean(draft.trim()) || attachments.length > 0) && !sending && !adding

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (canSend) onSend()
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        add([...event.dataTransfer.files])
      }}
      className={cn(
        'rounded-[24px] bg-surface p-2.5 shadow-composer transition-shadow',
        dragging && 'ring-2 ring-accent',
      )}
    >
      {attachments.length > 0 || adding ? (
        <div className="flex flex-wrap gap-1.5 px-1.5 pt-1 pb-1.5">
          {attachments.map((a) => (
            <AttachmentChip
              key={a.path}
              attachment={a}
              onRemove={() => setAttachments((list) => list.filter((x) => x.path !== a.path))}
            />
          ))}
          {adding ? <span className="px-1 py-1 text-2xs text-ink-3">Attaching…</span> : null}
        </div>
      ) : null}
      <textarea
        ref={inputRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (canSend) onSend()
          }
        }}
        onPaste={(e) => {
          const files = [...e.clipboardData.files]
          if (files.length) {
            e.preventDefault()
            add(files)
          }
        }}
        rows={Math.min(8, Math.max(1, draft.split('\n').length))}
        placeholder={dragging ? 'Drop files to attach them' : placeholder}
        aria-label="Message"
        className="block w-full resize-none bg-transparent px-2.5 py-2 text-[0.9375rem] leading-6 text-ink outline-none placeholder:text-ink-3"
      />
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          aria-label="Attach files"
          title="Attach PDFs, images or documents"
          onClick={() => fileInput.current?.click()}
          className="flex size-8 items-center justify-center rounded-full text-ink-2 ring-1 ring-line ring-inset hover:bg-hover hover:text-ink"
        >
          <Paperclip className="size-4" aria-hidden />
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            add([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        {picker}
        <span className="min-w-0 flex-1" />
        {mic}
        {streaming ? (
          <button
            type="button"
            aria-label="Stop"
            onClick={onStop}
            className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg hover:bg-accent-hover active:scale-90"
          >
            <Square className="size-3.5 fill-current" aria-hidden />
          </button>
        ) : (
          <button
            type="submit"
            aria-label="Send"
            disabled={!canSend}
            className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg transition-[transform,opacity] hover:bg-accent-hover active:scale-90 disabled:opacity-30"
          >
            <ArrowUp className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </form>
  )
}
