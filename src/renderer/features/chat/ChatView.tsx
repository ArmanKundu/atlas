import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Layers,
  NotebookPen,
  Plus,
  Square,
  Trash2,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react'
import { AUTO_HELPER, pickHelper } from '@shared/helper-pick'
import type { AgentInfo, Chat, ChatMessage, ChatSource } from '@shared/models'
import { Button, IconButton } from '@/design/Button'
import { Badge } from '@/design/Form'
import { Markdown } from '@/design/Markdown'
import { ErrorState } from '@/design/States'
import { useToast } from '@/design/Toast'
import { changed, db, useAction, useLive } from '@/lib/api'
import { cn } from '@/lib/cn'
import { useAppState } from '@/lib/app-state'
import { greetingFor } from '@/lib/greeting'
import { call, subscribe } from '@/lib/ipc'
import { useNow } from '@/lib/now'
import { providerName } from '@/features/ai/names'
import { MicButton } from '@/features/voice/MicButton'
import { HelperPicker } from './HelperPicker'
import { ShareActionCard } from '@/features/shared/ShareActionCard'
import { BoardCard } from '@/features/whiteboard/BoardCard'
import { ActionCard, HANDOFF_EVENT } from '@/features/agents/ActionCard'
import { AgentAvatar } from '@/features/agents/AgentAvatar'
import { characterForHelper, helperForPath } from '@shared/characters'
import { closeBoard, useOpenBoard } from '@/features/whiteboard/store'
import { WhiteboardPanel } from '@/features/whiteboard/WhiteboardPanel'

const CHAT_BLOCKS = {
  'atlas-share': (code: string) => <ShareActionCard code={code} />,
  'atlas-board': (code: string) => <BoardCard code={code} />,
  'atlas-action': (code: string) => <ActionCard code={code} />,
}
/** While a reply is still arriving, only the whiteboard draws live; other cards wait. */
const LIVE_BLOCKS = {
  'atlas-board': (code: string) => <BoardCard code={code} live />,
}

function parseCards(text: string): { front: string; back: string }[] {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start === -1 || end <= start) throw new Error('no cards')
  const parsed: unknown = JSON.parse(text.slice(start, end + 1))
  if (!Array.isArray(parsed)) throw new Error('no cards')
  return parsed.flatMap((item) => {
    const card = item as { front?: unknown; back?: unknown }
    return typeof card.front === 'string' && typeof card.back === 'string'
      ? [{ front: card.front, back: card.back }]
      : []
  })
}

/** When each reply in this session finished, for "Worked for 12s". */
const finishedAt = new Map<string, number>()

function seconds(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

/** "Thinking" with a running clock while the first words are on their way. */
function Thinking({ since }: { since: number }) {
  const now = useNow(250)
  return (
    <p className="flex items-center gap-2 text-ink-3">
      <span className="atlas-shimmer font-medium">Thinking</span>
      <span className="tabular-nums">{seconds(now - since)}</span>
    </p>
  )
}

/** A source chip that shows the passage it came from on hover or focus. */
function SourceChip({ source }: { source: ChatSource }) {
  return (
    <span className="group/src relative inline-flex">
      <Link
        to={`/viewer/${source.sourceId}?page=${source.page}`}
        className="inline-flex h-6 max-w-[240px] items-center gap-1.5 rounded-full bg-hover px-2 text-2xs text-ink-2 hover:bg-active hover:text-ink"
      >
        <span className="grid size-4 place-items-center rounded-full bg-surface font-mono text-[0.625rem] text-ink-2 ring-1 ring-line">
          {source.n}
        </span>
        <span className="truncate">{source.title}</span>
        <span className="shrink-0 text-ink-3">p.{source.page}</span>
      </Link>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-0 z-20 mb-1.5 w-[300px] rounded-lg bg-surface p-3 text-2xs leading-4 text-ink-2 opacity-0 shadow-pop ring-1 ring-line transition-opacity group-focus-within/src:visible group-focus-within/src:opacity-100 group-hover/src:visible group-hover/src:opacity-100"
      >
        <span className="mb-1 flex items-center gap-1.5 font-medium text-ink">
          <BookOpen className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{source.title}</span>
          <span className="shrink-0 text-ink-3">page {source.page}</span>
        </span>
        <span className="line-clamp-4">{source.snippet}</span>
      </span>
    </span>
  )
}

/** "Worked for 12s · used 3 of your resources", opening to the sources it read. */
function WorkedFor({ message }: { message: ChatMessage }) {
  const [open, setOpen] = useState(false)
  const done = finishedAt.get(message.id)
  const used = message.sources.length
  if (!done && used === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={used === 0}
        aria-expanded={open}
        className="flex w-fit items-center gap-1.5 text-2xs text-ink-3 enabled:hover:text-ink-2"
      >
        <Check className="size-3.5" aria-hidden />
        {done ? `Worked for ${seconds(done - message.createdAt)}` : 'Answered'}
        {used > 0 ? ` · used ${used} of your resource${used === 1 ? '' : 's'}` : ''}
        {used > 0 ? (
          <ChevronDown
            className={cn('size-3.5 transition-transform', open && 'rotate-180')}
            aria-hidden
          />
        ) : null}
      </button>
      {open ? (
        <div className="flex flex-wrap gap-1.5">
          {message.sources.map((source) => (
            <SourceChip key={source.n} source={source} />
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** Ways to start, each with the specialist who takes it. */
const STARTERS = [
  { helper: 'planner', text: 'What do I have due this week?' },
  { helper: 'tutor', text: 'Explain a concept on the whiteboard' },
  { helper: 'examiner', text: 'Find me a past exam question to try' },
  { helper: 'cards', text: 'Quiz me on what I keep getting wrong' },
] as const

function NoAiBanner() {
  return (
    <div className="mt-5 flex items-center gap-3 rounded-[14px] bg-warn-soft px-4 py-3 text-left text-ink">
      <span>No AI is connected yet, so the assistant cannot answer.</span>
      <Link to="/settings?tab=ai" className="shrink-0 font-medium underline underline-offset-2">
        Connect AI
      </Link>
    </div>
  )
}

function MessageBubble({
  message,
  subjectId,
  helper,
}: {
  message: ChatMessage
  subjectId: string | null
  helper: string | null
}) {
  const toast = useToast()
  const [rated, setRated] = useState<'up' | 'down' | null>(null)
  const saveNote = useAction(async () => {
    await db.create('notes', {
      subjectId,
      title:
        message.contentMd
          .replace(/[#*_`]/g, '')
          .trim()
          .split('\n')[0]
          ?.slice(0, 80) || 'Saved answer',
      bodyMd: message.contentMd,
    })
    toast({ title: 'Saved to notes' })
  })
  const makeCards = useAction(async () => {
    const result = await call('ai:complete', {
      task: 'flashcards',
      prompt: message.contentMd,
      subjectId,
    })
    const cards = parseCards(result.text)
    for (const card of cards)
      await db.create('flashcards', {
        subjectId,
        frontMd: card.front,
        backMd: card.back,
        origin: 'ai',
        due: Date.now(),
      })
    toast({ title: `Made ${cards.length} flashcards`, description: 'They are due for review now.' })
  })

  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[75%] rounded-[20px] bg-sunken px-4 py-2.5 text-[0.9375rem] leading-6 whitespace-pre-wrap text-ink">
          {message.contentMd}
        </div>
      </div>
    )
  }
  const streaming = message.status === 'streaming'
  const who = characterForHelper(helper)
  return (
    <div className="group flex gap-3">
      <AgentAvatar who={who} size={24} thinking={streaming} title={who.name} className="mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-[0.9375rem] leading-7">
        {streaming && !message.contentMd ? <Thinking since={message.createdAt} /> : null}
        {message.status === 'done' ? <WorkedFor message={message} /> : null}
        {message.contentMd ? (
          <Markdown blocks={streaming ? LIVE_BLOCKS : CHAT_BLOCKS}>{message.contentMd}</Markdown>
        ) : null}
        {message.status === 'error' ? (
          <ErrorState title="The reply stopped">{message.error ?? 'Try again.'}</ErrorState>
        ) : null}
        {message.status === 'cancelled' ? <p className="text-ink-3">Stopped.</p> : null}
        {message.sources.length > 0 && !streaming ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {message.sources.map((source) => (
              <SourceChip key={source.n} source={source} />
            ))}
          </div>
        ) : null}
        {message.status === 'done' ? (
          <div className="flex items-center gap-1 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            {message.provider ? <Badge>Written by {providerName(message.provider)}</Badge> : null}
            <IconButton
              label="Copy"
              size="sm"
              onClick={() =>
                void navigator.clipboard
                  .writeText(message.contentMd)
                  .then(() => toast({ title: 'Copied' }))
              }
            >
              <Copy className="size-3.5" aria-hidden />
            </IconButton>
            <IconButton
              label="Save to notes"
              size="sm"
              disabled={saveNote.pending}
              onClick={() => void saveNote.run()}
            >
              <NotebookPen className="size-3.5" aria-hidden />
            </IconButton>
            <IconButton
              label={makeCards.pending ? 'Making flashcards…' : 'Make flashcards'}
              size="sm"
              disabled={makeCards.pending}
              onClick={() => void makeCards.run()}
            >
              <Layers className="size-3.5" aria-hidden />
            </IconButton>
            <IconButton
              label="Good answer"
              size="sm"
              active={rated === 'up'}
              onClick={() => {
                setRated('up')
                toast({ title: 'Thanks, Atlas will keep answering like this' })
              }}
            >
              <ThumbsUp className="size-3.5" aria-hidden />
            </IconButton>
            <IconButton
              label="Not helpful"
              size="sm"
              active={rated === 'down'}
              onClick={() => {
                setRated('down')
                toast({ title: 'Thanks. Ask a follow-up to steer it' })
              }}
            >
              <ThumbsDown className="size-3.5" aria-hidden />
            </IconButton>
            {makeCards.error || saveNote.error ? (
              <span role="alert" className="text-danger">
                {makeCards.error ?? saveNote.error}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

/**
 * The assistant: specialist helpers and a streaming conversation grounded in the student's own
 * library. It is Atlas's home screen (history in the sidebar, the open chat in the address),
 * docked beside any tool, and inside a subject's Ask tab (with its own history list).
 */
export function ChatView({
  subjectId = null,
  mode = 'subject',
}: {
  subjectId?: string | null
  /** home: the main screen; dock: a narrow column beside a tool; subject: a subject's tab. */
  mode?: 'home' | 'dock' | 'subject'
}) {
  const [params, setParams] = useSearchParams()
  const home = mode === 'home'
  const dock = mode === 'dock'
  // A chat started elsewhere (the Today page, the sidebar) opens straight away.
  const [activeId, setActiveId] = useState<string | null>(() => (dock ? null : params.get('chat')))
  const location = useLocation()
  // Beside a page, the specialist for that page answers (Planner beside the calendar).
  const [agentId, setAgentId] = useState(
    () =>
      (dock ? helperForPath(location.pathname) : home ? params.get('agent') : null) ?? AUTO_HELPER,
  )
  // On the home screen the address says which chat is open, so the sidebar can switch chats.
  const urlKey = home ? `${params.get('chat') ?? ''}|${params.get('new') ?? ''}` : ''
  const [seenKey, setSeenKey] = useState(urlKey)
  if (urlKey !== seenKey) {
    setSeenKey(urlKey)
    setActiveId(params.get('chat'))
    // "New chat with Maths" from the sidebar's team row.
    const asked = params.get('agent')
    if (asked) setAgentId(asked)
  }
  const { meta } = useAppState()
  const now = useNow()
  const [loaded, setLoaded] = useState<{ chatId: string | null; items: ChatMessage[] }>({
    chatId: null,
    items: [],
  })
  // Another page can start a question, e.g. “Check my work” after a scan.
  const [draft, setDraft] = useState(() => (dock ? '' : (params.get('ask') ?? '')))
  const bottom = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  const agents = useLive([], () => call('ai:agents'))
  const subject = useLive(
    ['subjects'],
    () => (subjectId ? db.get('subjects', subjectId) : Promise.resolve(null)),
    [subjectId],
  )
  // Helpers grouped by purpose. Inside a subject, the ones made for that kind of subject come
  // first and helpers for other kinds of subject are left out.
  const agentGroups = useMemo(() => {
    const kind = subject.data?.kind
    const groups = new Map<string, AgentInfo[]>()
    for (const item of agents.data ?? []) {
      const made = item.kinds && kind ? item.kinds.includes(kind) : false
      if (subjectId && item.kinds && !made) continue
      const group = made ? `For ${subject.data?.name ?? 'this subject'}` : item.group
      groups.set(group, [...(groups.get(group) ?? []), item])
    }
    return [...groups]
      .map(([group, items]) => ({ group, items }))
      .sort((a, b) => Number(b.group.startsWith('For ')) - Number(a.group.startsWith('For ')))
  }, [agents.data, subject.data, subjectId])
  const chats = useLive(
    ['chats'],
    () =>
      db.list('chats', {
        where: subjectId ? { subjectId } : undefined,
        orderBy: 'updatedAt',
        desc: true,
      }),
    [subjectId],
  )
  const config = useLive(['ai'], () => call('ai:config'))
  const active = useMemo(
    () => chats.data?.find((c) => c.id === activeId) ?? null,
    [chats.data, activeId],
  )
  const agent: AgentInfo | undefined = agents.data?.find((a) => a.id === (active?.agent ?? agentId))
  // A specialist handed over: the open chat continues with them.
  useEffect(() => {
    const onHandoff = (event: Event): void => {
      const helper = (event as CustomEvent<string | null>).detail
      if (!helper) return
      if (active) void db.update('chats', active.id, { agent: helper })
      else setAgentId(helper)
    }
    window.addEventListener(HANDOFF_EVENT, onHandoff)
    return () => window.removeEventListener(HANDOFF_EVENT, onHandoff)
  }, [active])
  const messages = useMemo(
    () => (loaded.chatId === activeId ? loaded.items : []),
    [loaded, activeId],
  )
  const setMessages = useCallback(
    (update: (current: ChatMessage[]) => ChatMessage[], chatId: string | null = activeId) =>
      setLoaded((current) => ({
        chatId,
        items: update(current.chatId === chatId ? current.items : []),
      })),
    [activeId],
  )
  const streaming = messages.some((m) => m.status === 'streaming')

  useEffect(() => {
    if (!activeId) return
    let cancelled = false
    void call('ai:messages', { chatId: activeId }).then((rows) => {
      if (cancelled) return
      // A message sent while this was loading must not be wiped by the older list.
      setLoaded((current) => {
        if (current.chatId !== activeId) return { chatId: activeId, items: rows }
        const known = new Set(rows.map((r) => r.id))
        const extra = current.items.filter((m) => !known.has(m.id) && !m.id.startsWith('pending:'))
        const pending = rows.length ? [] : current.items.filter((m) => m.id.startsWith('pending:'))
        return { chatId: activeId, items: [...rows, ...extra, ...pending] }
      })
    })
    return () => {
      cancelled = true
    }
  }, [activeId])

  useEffect(
    () =>
      subscribe('ai:delta', ({ chatId, messageId, text }) => {
        if (chatId !== activeId) return
        setMessages((current) =>
          current.map((m) => (m.id === messageId ? { ...m, contentMd: m.contentMd + text } : m)),
        )
      }),
    [activeId, setMessages],
  )
  useEffect(
    () =>
      subscribe('ai:finished', ({ chatId, message }) => {
        if (!finishedAt.has(message.id)) finishedAt.set(message.id, Date.now())
        changed('chats')
        if (chatId !== activeId) return
        setMessages((current) =>
          current.some((m) => m.id === message.id)
            ? current.map((m) => (m.id === message.id ? message : m))
            : [...current.filter((m) => !m.id.startsWith('pending:assistant')), message],
        )
      }),
    [activeId, setMessages],
  )
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  const send = useAction(async () => {
    const content = draft.trim()
    if (!content || streaming) return
    let chatId = activeId
    if (!chatId) {
      const helper =
        agentId === AUTO_HELPER
          ? pickHelper(
              content,
              agentGroups.flatMap((g) => g.items.map((a) => a.id)),
              subject.data?.kind,
            )
          : agentId
      const chat: Chat = await db.create('chats', { subjectId, agent: helper })
      chatId = chat.id
      setActiveId(chat.id)
      if (home) {
        const key = `${chat.id}|`
        setSeenKey(key)
        setParams({ chat: chat.id }, { replace: true })
      }
    }
    setDraft('')
    // Show the question straight away, with "Thinking", while it is saved and sent.
    const target = chatId
    const startedAt = Date.now()
    const optimistic: ChatMessage[] = [
      {
        id: `pending:user:${startedAt}`,
        chatId: target,
        role: 'user',
        contentMd: content,
        status: 'done',
        sources: [],
        error: null,
        provider: null,
        model: null,
        createdAt: startedAt,
      },
      {
        id: `pending:assistant:${startedAt}`,
        chatId: target,
        role: 'assistant',
        contentMd: '',
        status: 'streaming',
        sources: [],
        error: null,
        provider: null,
        model: null,
        createdAt: startedAt,
      },
    ]
    setMessages((current) => [...current, ...optimistic], target)
    try {
      const { user, assistant } = await call('ai:send', { chatId: target, content })
      setMessages(
        (current) => [
          ...current.filter(
            (m) => !m.id.startsWith('pending:') && m.id !== user.id && m.id !== assistant.id,
          ),
          user,
          assistant,
        ],
        target,
      )
    } catch (error) {
      setMessages((current) => current.filter((m) => !m.id.startsWith('pending:')), target)
      setDraft(content)
      throw error
    }
    changed('chats')
  })

  const newChat = useCallback((agentChoice?: string) => {
    setActiveId(null)
    if (agentChoice) setAgentId(agentChoice)
    requestAnimationFrame(() => input.current?.focus())
  }, [])

  const noAi = config.data?.defaultProvider === null
  const empty = messages.length === 0
  const errorLine = send.error ? (
    <p role="alert" className="mb-2 text-danger">
      {send.error}
    </p>
  ) : null
  const board = useOpenBoard()

  return (
    <div className="flex h-full min-h-0">
      <aside
        className={cn(
          'flex w-[232px] shrink-0 flex-col border-r border-line',
          (board || mode !== 'subject') && 'hidden',
        )}
      >
        <div className="p-3">
          <Button
            className="w-full"
            icon={<Plus className="size-3.5" aria-hidden />}
            onClick={() => newChat()}
          >
            New chat
          </Button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {(chats.data ?? []).length === 0 ? (
            <li className="px-2 py-2 text-ink-3">
              Your chats are saved here so you can read back through them.
            </li>
          ) : null}
          {chats.data?.map((chat) => (
            <li key={chat.id} className="group relative">
              <button
                type="button"
                onClick={() => setActiveId(chat.id)}
                aria-current={chat.id === activeId}
                className="block w-full rounded-md px-2 py-1.5 pr-8 text-left text-ink-2 hover:bg-hover aria-[current=true]:bg-hover aria-[current=true]:text-ink"
              >
                <span className="block truncate font-medium">{chat.title}</span>
                <span className="block truncate text-2xs text-ink-3">
                  {agents.data?.find((a) => a.id === chat.agent)?.name ?? 'Tutor'} ·{' '}
                  {new Date(chat.updatedAt).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                  })}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Delete chat ${chat.title}`}
                onClick={() => {
                  void db.remove('chats', chat.id)
                  if (chat.id === activeId) setActiveId(null)
                }}
                className="absolute top-1.5 right-1 hidden size-6 items-center justify-center rounded-md text-ink-3 group-hover:flex hover:bg-active hover:text-ink focus-visible:flex"
              >
                <Trash2 className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        {empty && !dock ? (
          // ChatGPT-style start: the greeting and the message box sit together in the middle.
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 pb-[8vh]">
            <div className="flex w-full max-w-[720px] flex-col items-center">
              <AgentAvatar id={characterForHelper(agentId).id} size={52} thinking={streaming} />
              <h1 className="mt-5 text-center text-[2rem] leading-10 font-semibold tracking-[-0.03em] text-ink">
                {home
                  ? `${greetingFor(new Date(now).getHours())}${meta?.name ? `, ${meta.name}` : ''}`
                  : 'What are we working on?'}
              </h1>
              {agentId !== AUTO_HELPER ? (
                <p className="mt-1 text-[0.9375rem] text-ink-2">
                  {characterForHelper(agentId).name} · {characterForHelper(agentId).role}
                </p>
              ) : null}
              {noAi ? <NoAiBanner /> : null}
              <div className="mt-7 w-full">
                {errorLine}
                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    void send.run()
                  }}
                  className="rounded-[24px] bg-surface p-2.5 shadow-composer transition-shadow"
                >
                  <textarea
                    ref={input}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        void send.run()
                      }
                    }}
                    rows={Math.min(8, Math.max(1, draft.split('\n').length))}
                    placeholder={agent?.placeholder ?? 'Ask anything'}
                    aria-label="Message"
                    className="block w-full resize-none bg-transparent px-2.5 py-2 text-[0.9375rem] leading-6 text-ink outline-none placeholder:text-ink-3"
                  />
                  <div className="flex items-center gap-2 pt-1">
                    <HelperPicker
                      value={active?.agent ?? agentId}
                      groups={agentGroups}
                      disabled={Boolean(active)}
                      onChange={setAgentId}
                    />
                    <span className="min-w-0 flex-1" />
                    <MicButton
                      onText={(text) => {
                        setDraft((d) => (d.trim() ? `${d.trim()} ${text}` : text))
                        requestAnimationFrame(() => input.current?.focus())
                      }}
                    />
                    {streaming ? (
                      <button
                        type="button"
                        aria-label="Stop"
                        onClick={() => activeId && void call('ai:cancel', { chatId: activeId })}
                        className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg hover:bg-accent-hover active:scale-90"
                      >
                        <Square className="size-3.5 fill-current" aria-hidden />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        aria-label="Send"
                        disabled={!draft.trim() || send.pending}
                        className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg transition-[transform,opacity] hover:bg-accent-hover active:scale-90 disabled:opacity-30"
                      >
                        <ArrowUp className="size-4" aria-hidden />
                      </button>
                    )}
                  </div>
                </form>
              </div>
              <div className="mt-4 grid w-full grid-cols-2 gap-2.5 md:grid-cols-4">
                {STARTERS.map((starter) => {
                  const who = characterForHelper(starter.helper)
                  return (
                    <button
                      key={starter.text}
                      type="button"
                      onClick={() => {
                        setAgentId(starter.helper)
                        setDraft(starter.text)
                        requestAnimationFrame(() => input.current?.focus())
                      }}
                      className="flex flex-col items-start gap-2.5 rounded-[16px] p-3.5 text-left ring-1 ring-line transition-[background-color,transform] duration-150 ring-inset hover:bg-sunken active:scale-[0.98]"
                    >
                      <AgentAvatar who={who} size={22} />
                      <span className="text-ink-2">{starter.text}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div
                className={cn(
                  'mx-auto flex max-w-[760px] flex-col gap-7',
                  dock ? 'px-4 py-4' : 'px-6 pt-6 pb-10',
                )}
              >
                {empty ? (
                  <div className="flex flex-col items-center pt-4 text-center">
                    <AgentAvatar
                      id={characterForHelper(active?.agent ?? agentId).id}
                      size={44}
                      thinking={streaming}
                    />
                    <h2 className="mt-3 text-[1.0625rem] font-semibold tracking-[-0.01em]">
                      Ask {characterForHelper(active?.agent ?? agentId).name}
                    </h2>
                    <p className="mt-0.5 text-2xs text-ink-3">
                      {characterForHelper(active?.agent ?? agentId).role}
                    </p>
                    {noAi ? <NoAiBanner /> : null}
                  </div>
                ) : (
                  messages.map((message) => (
                    <MessageBubble
                      key={message.id}
                      message={message}
                      subjectId={subjectId}
                      helper={active?.agent ?? agentId}
                    />
                  ))
                )}
                <div ref={bottom} />
              </div>
            </div>
            <div className={cn('mx-auto w-full max-w-[760px]', dock ? 'px-3 pb-3' : 'px-6 pb-5')}>
              {errorLine}
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  void send.run()
                }}
                className="rounded-[24px] bg-surface p-2.5 shadow-composer transition-shadow"
              >
                <textarea
                  ref={input}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void send.run()
                    }
                  }}
                  rows={Math.min(8, Math.max(1, draft.split('\n').length))}
                  placeholder={agent?.placeholder ?? 'Ask anything'}
                  aria-label="Message"
                  className="block w-full resize-none bg-transparent px-2.5 py-2 text-[0.9375rem] leading-6 text-ink outline-none placeholder:text-ink-3"
                />
                <div className="flex items-center gap-2 pt-1">
                  <HelperPicker
                    value={active?.agent ?? agentId}
                    groups={agentGroups}
                    disabled={Boolean(active)}
                    onChange={setAgentId}
                  />
                  <span className="min-w-0 flex-1" />
                  <MicButton
                    onText={(text) => {
                      setDraft((d) => (d.trim() ? `${d.trim()} ${text}` : text))
                      requestAnimationFrame(() => input.current?.focus())
                    }}
                  />
                  {streaming ? (
                    <button
                      type="button"
                      aria-label="Stop"
                      onClick={() => activeId && void call('ai:cancel', { chatId: activeId })}
                      className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg hover:bg-accent-hover active:scale-90"
                    >
                      <Square className="size-3.5 fill-current" aria-hidden />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      aria-label="Send"
                      disabled={!draft.trim() || send.pending}
                      className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg transition-[transform,opacity] hover:bg-accent-hover active:scale-90 disabled:opacity-30"
                    >
                      <ArrowUp className="size-4" aria-hidden />
                    </button>
                  )}
                </div>
              </form>
              {dock ? null : (
                <p className="mt-2 text-center text-2xs text-ink-3">
                  Atlas can make mistakes. Check important answers against your course.
                </p>
              )}
            </div>
          </>
        )}
      </section>
      {board ? (
        <WhiteboardPanel
          key={board.key}
          board={board.board}
          subjectId={subjectId}
          onClose={closeBoard}
        />
      ) : null}
    </div>
  )
}
