import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router'
import { CheckSquare, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from 'lucide-react'
import { characterForHelper } from '@shared/characters'
import type { Chat } from '@shared/models'
import { Menu } from '@/design/Menu'
import { useToast } from '@/design/Toast'
import { AgentAvatar } from '@/features/agents/AgentAvatar'
import { changed, db, useLive } from '@/lib/api'
import { cn } from '@/lib/cn'

/** How long a deleted chat can be brought back before it is removed. */
const UNDO_MS = 6000
/** Chats shown before "Show more". */
const FIRST = 15

/**
 * Chats waiting out their undo time. Kept outside React so a delete still happens if the
 * sidebar re-renders or the chat list reloads in the meantime.
 */
const pending = new Map<string, ReturnType<typeof setTimeout>>()

function scheduleRemove(ids: string[]): void {
  for (const id of ids) {
    const timer = setTimeout(() => {
      pending.delete(id)
      void db.remove('chats', id).then(() => changed('chats'))
    }, UNDO_MS)
    pending.set(id, timer)
  }
}

function undoRemove(ids: string[]): void {
  for (const id of ids) {
    clearTimeout(pending.get(id))
    pending.delete(id)
  }
}

/**
 * Recent chats in the sidebar: pinned first, then newest. Hover a chat for its menu (pin,
 * rename, select, delete); "Select" ticks several to delete at once. Deletes can be undone for
 * a few seconds.
 */
export function Recents({
  section,
  rowClass,
}: {
  section: (props: { title: string; action?: ReactNode; children: ReactNode }) => ReactNode
  rowClass: (active: boolean) => string
}) {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [all, setAll] = useState(false)
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(pending.keys()))
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [renaming, setRenaming] = useState<string | null>(null)
  const chats = useLive(
    ['chats'],
    () => db.list('chats', { orderBy: 'updatedAt', desc: true, limit: all ? 500 : FIRST + 10 }),
    [all],
  )
  const open = pathname === '/' ? params.get('chat') : null

  const list = (chats.data ?? [])
    .filter((c) => !hidden.has(c.id))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
  const shown = all ? list : list.slice(0, FIRST)

  const remove = (ids: string[]): void => {
    if (!ids.length) return
    setHidden((h) => new Set([...h, ...ids]))
    scheduleRemove(ids)
    if (open && ids.includes(open)) void navigate('/')
    setSelecting(false)
    setSelected(new Set())
    toast({
      title: ids.length === 1 ? 'Chat deleted' : `${ids.length} chats deleted`,
      action: {
        label: 'Undo',
        onSelect: () => {
          undoRemove(ids)
          setHidden((h) => new Set([...h].filter((id) => !ids.includes(id))))
        },
      },
    })
  }

  if (!list.length) return null

  const header = selecting ? (
    <span className="flex items-center gap-1">
      <button
        type="button"
        disabled={selected.size === 0}
        onClick={() => remove([...selected])}
        className="rounded-md px-1.5 py-0.5 text-2xs font-medium text-danger hover:bg-hover disabled:opacity-40"
      >
        Delete {selected.size || ''}
      </button>
      <button
        type="button"
        onClick={() => {
          setSelecting(false)
          setSelected(new Set())
        }}
        className="rounded-md px-1.5 py-0.5 text-2xs text-ink-3 hover:bg-hover hover:text-ink"
      >
        Cancel
      </button>
    </span>
  ) : null

  return section({
    title: 'Recents',
    action: header,
    children: (
      <>
        {shown.map((chat) => (
          <ChatRow
            key={chat.id}
            chat={chat}
            current={chat.id === open}
            rowClass={rowClass}
            selecting={selecting}
            selected={selected.has(chat.id)}
            renaming={renaming === chat.id}
            onToggle={() =>
              setSelected((s) => {
                const next = new Set(s)
                if (next.has(chat.id)) next.delete(chat.id)
                else next.add(chat.id)
                return next
              })
            }
            onRename={() => setRenaming(chat.id)}
            onRenamed={(title) => {
              setRenaming(null)
              if (title && title !== chat.title)
                void db.update('chats', chat.id, { title }).then(() => changed('chats'))
            }}
            onPin={() =>
              void db
                .update('chats', chat.id, { pinned: !chat.pinned })
                .then(() => changed('chats'))
            }
            onSelect={() => {
              setSelecting(true)
              setSelected(new Set([chat.id]))
            }}
            onDelete={() => remove([chat.id])}
          />
        ))}
        {list.length > FIRST || (chats.data?.length ?? 0) > FIRST ? (
          <button
            type="button"
            onClick={() => setAll((a) => !a)}
            className="h-7 rounded-[10px] px-2.5 text-left text-2xs text-ink-3 hover:bg-hover hover:text-ink"
          >
            {all ? 'Show fewer' : 'Show all chats'}
          </button>
        ) : null}
      </>
    ),
  })
}

function ChatRow({
  chat,
  current,
  rowClass,
  selecting,
  selected,
  renaming,
  onToggle,
  onRename,
  onRenamed,
  onPin,
  onSelect,
  onDelete,
}: {
  chat: Chat
  current: boolean
  rowClass: (active: boolean) => string
  selecting: boolean
  selected: boolean
  renaming: boolean
  onToggle: () => void
  onRename: () => void
  onRenamed: (title: string) => void
  onPin: () => void
  onSelect: () => void
  onDelete: () => void
}) {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (renaming) field.current?.select()
  }, [renaming])

  const face = <AgentAvatar id={characterForHelper(chat.agent).id} size={15} />

  if (renaming)
    return (
      <form
        className={cn(rowClass(true), 'pr-1')}
        onSubmit={(e) => {
          e.preventDefault()
          onRenamed(field.current?.value.trim() ?? '')
        }}
      >
        {face}
        <input
          ref={field}
          defaultValue={chat.title}
          aria-label="Chat name"
          maxLength={120}
          onBlur={(e) => onRenamed(e.target.value.trim())}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onRenamed('')
          }}
          className="min-w-0 flex-1 bg-transparent text-ink outline-none"
        />
      </form>
    )

  if (selecting)
    return (
      <label className={cn(rowClass(selected), 'cursor-default')}>
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          className="size-3.5 accent-[var(--color-accent)]"
        />
        <span className="truncate">{chat.title}</span>
      </label>
    )

  return (
    <div className="group/chat relative">
      <NavLink
        to={`/?chat=${chat.id}`}
        aria-current={current ? 'page' : undefined}
        className={cn(rowClass(current), 'pr-8')}
      >
        {face}
        <span className="truncate">{chat.title}</span>
        {chat.pinned ? <Pin className="ml-auto size-3 shrink-0 text-ink-3" aria-hidden /> : null}
      </NavLink>
      <div className="absolute top-1 right-1 opacity-0 group-hover/chat:opacity-100 focus-within:opacity-100 has-[[data-state=open]]:opacity-100">
        <Menu
          trigger={
            <button
              type="button"
              aria-label={`Options for ${chat.title}`}
              className="flex size-6 items-center justify-center rounded-md text-ink-3 hover:bg-active hover:text-ink"
            >
              <MoreHorizontal className="size-3.5" aria-hidden />
            </button>
          }
          items={[
            {
              label: chat.pinned ? 'Unpin' : 'Pin to top',
              icon: chat.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />,
              onSelect: onPin,
            },
            { label: 'Rename', icon: <Pencil className="size-4" />, onSelect: onRename },
            {
              label: 'Select several',
              icon: <CheckSquare className="size-4" />,
              onSelect: onSelect,
            },
            { label: 'Delete', icon: <Trash2 className="size-4" />, onSelect: onDelete },
          ]}
        />
      </div>
    </div>
  )
}
