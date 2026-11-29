import { useState, type ReactElement, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router'
import { ChevronRight, Plus, Search, Settings, SquarePen } from 'lucide-react'
import { CHARACTERS, characterForHelper } from '@shared/characters'
import type { Subject } from '@shared/models'
import { SubjectDot } from '@/design/Form'
import { Kbd } from '@/design/Kbd'
import { Tooltip } from '@/design/Tooltip'
import { AgentAvatar } from '@/features/agents/AgentAvatar'
import { useSharedStatus } from '@/features/shared/useSharedStatus'
import { db, useLive } from '@/lib/api'
import { useAppState, useSubjects } from '@/lib/app-state'
import { cn } from '@/lib/cn'
import { isMac, modKey } from '@/lib/keys'
import { useNow } from '@/lib/now'
import { NAV_ADMIN, NAV_PRIMARY, type NavItem } from './nav'

const DAY = 86_400_000

/** One sidebar row: 32 px tall, a 10 px radius, a quiet fill when selected (D-060). */
const row = (collapsed: boolean, active = false): string =>
  cn(
    'flex h-8 items-center gap-2.5 rounded-[10px] text-ink-2 select-none',
    'transition-colors duration-100 ease-out hover:bg-hover hover:text-ink',
    collapsed ? 'w-9 justify-center' : 'px-2.5',
    active && 'bg-active text-ink hover:bg-active',
  )

/** In the icon rail every item gets a tooltip with its name. */
function Wrap({
  label,
  collapsed,
  shortcut,
  children,
}: {
  label: string
  collapsed: boolean
  shortcut?: string
  children: ReactElement
}) {
  return collapsed ? (
    <Tooltip label={label} shortcut={shortcut} side="right">
      {children}
    </Tooltip>
  ) : (
    children
  )
}

function PlaceLink({
  item,
  collapsed,
  badge,
}: {
  item: NavItem
  collapsed: boolean
  badge?: ReactNode
}) {
  return (
    <Wrap label={item.label} collapsed={collapsed}>
      <NavLink
        to={item.to}
        aria-label={collapsed ? item.label : undefined}
        className={({ isActive }) => row(collapsed, isActive)}
      >
        <item.icon className="size-[17px] shrink-0" strokeWidth={1.8} aria-hidden />
        {collapsed ? null : <span className="min-w-0 flex-1 truncate">{item.label}</span>}
        {collapsed ? null : badge}
      </NavLink>
    </Wrap>
  )
}

/** A section label that folds its rows away, like ChatGPT's sidebar groups. */
function Section({
  title,
  action,
  children,
  initiallyOpen = true,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  initiallyOpen?: boolean
}) {
  const [open, setOpen] = useState(initiallyOpen)
  return (
    <div className="mt-4">
      <div className="group flex h-7 items-center pr-1 pl-2.5">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex flex-1 items-center gap-1 text-2xs font-medium text-ink-3 select-none hover:text-ink-2"
        >
          {title}
          <ChevronRight
            className={cn(
              'size-3 opacity-0 transition-[transform,opacity] duration-150 group-hover:opacity-100',
              open && 'rotate-90',
            )}
            aria-hidden
          />
        </button>
        {action}
      </div>
      {open ? <div className="flex flex-col gap-px">{children}</div> : null}
    </div>
  )
}

/** The team as a row of faces: tap one to start a chat with that specialist. */
function Team() {
  const navigate = useNavigate()
  const team = CHARACTERS.filter((c) => c.id !== 'atlas')
  return (
    <div className="mt-4 px-1.5">
      <p className="px-1 pb-1.5 text-2xs font-medium text-ink-3 select-none">Agents</p>
      <div className="grid grid-cols-8 gap-0.5">
        {team.map((who) => (
          <Tooltip key={who.id} label={`${who.name}: ${who.role}`} side="bottom">
            <button
              type="button"
              aria-label={`New chat with ${who.name}`}
              onPointerDown={() =>
                void navigate(`/?new=${Date.now().toString(36)}&agent=${who.helpers[0] ?? ''}`)
              }
              className="flex aspect-square items-center justify-center rounded-[10px] transition-transform duration-150 ease-out hover:bg-hover active:scale-90"
            >
              <AgentAvatar who={who} size={22} />
            </button>
          </Tooltip>
        ))}
      </div>
    </div>
  )
}

function SubjectLink({ subject }: { subject: Subject }) {
  return (
    <NavLink to={`/subjects/${subject.id}`} className={({ isActive }) => row(false, isActive)}>
      <span className="flex size-[17px] shrink-0 items-center justify-center">
        <SubjectDot colour={subject.colour} className="size-2" />
      </span>
      <span className="truncate">{subject.name}</span>
    </NavLink>
  )
}

/** Recent chats, each with the face of the specialist who answered. */
function Recents() {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const chats = useLive(['chats'], () =>
    db.list('chats', { orderBy: 'updatedAt', desc: true, limit: 15 }),
  )
  const open = pathname === '/' ? params.get('chat') : null
  if (!chats.data?.length) return null
  return (
    <Section title="Recents">
      {chats.data.map((chat) => (
        <NavLink
          key={chat.id}
          to={`/?chat=${chat.id}`}
          aria-current={chat.id === open ? 'page' : undefined}
          className={row(false, chat.id === open)}
        >
          <AgentAvatar id={characterForHelper(chat.agent).id} size={15} />
          <span className="truncate">{chat.title}</span>
        </NavLink>
      ))}
    </Section>
  )
}

/**
 * The sidebar, ChatGPT-style: new chat and search, five places, the team, subjects and recent
 * chats, and the student at the bottom. Everything else lives in Study (D-059, D-060).
 */
export function Sidebar({
  collapsed,
  onOpenPalette,
}: {
  collapsed: boolean
  onOpenPalette: () => void
}) {
  const mac = isMac()
  const now = useNow()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const { meta } = useAppState()
  const subjects = useSubjects()
  const shared = useSharedStatus()
  const unread = shared.data?.unread ?? 0
  const newChat = (): void => void navigate(`/?new=${Date.now().toString(36)}`)
  const onNewChat = pathname === '/' && !params.get('chat')

  const nextExam = subjects
    .flatMap((subject) =>
      subject.examDates
        .filter((exam) => exam.date >= now - DAY)
        .map((exam) => ({ ...exam, subject: subject.name })),
    )
    .sort((a, b) => a.date - b.date)[0]
  const name = meta?.name ?? 'You'
  const initials =
    name
      .split(/\s+/)
      .map((w) => w[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'A'

  return (
    <nav
      aria-label="Main"
      className={cn(
        'atlas-sidebar flex h-full shrink-0 flex-col bg-canvas transition-[width] duration-200 ease-out',
        collapsed ? 'w-[var(--atlas-sidebar-rail-w)] items-center' : 'w-[var(--atlas-sidebar-w)]',
      )}
    >
      {/* macOS keeps its window buttons in this strip; it also drags the window. */}
      <div className={cn('app-drag w-full shrink-0', mac ? 'h-[52px]' : 'h-3')} />

      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-y-auto pb-2',
          collapsed ? 'items-center gap-px' : 'px-2.5',
        )}
      >
        <div className={cn('flex flex-col gap-px', collapsed && 'items-center')}>
          <Wrap label="New chat" collapsed={collapsed} shortcut={modKey('J')}>
            <button
              type="button"
              onPointerDown={newChat}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && newChat()}
              aria-label={collapsed ? 'New chat' : undefined}
              className={cn(row(collapsed, onNewChat), 'group')}
            >
              <SquarePen className="size-[17px] shrink-0" strokeWidth={1.8} aria-hidden />
              {collapsed ? null : (
                <>
                  <span className="flex-1 text-left">New chat</span>
                  <span className="opacity-0 transition-opacity group-hover:opacity-100">
                    <Kbd>{modKey('J')}</Kbd>
                  </span>
                </>
              )}
            </button>
          </Wrap>
          <Wrap label="Search" collapsed={collapsed} shortcut={modKey('K')}>
            <button
              type="button"
              onClick={onOpenPalette}
              aria-label={collapsed ? 'Search' : undefined}
              className={cn(row(collapsed), 'group')}
            >
              <Search className="size-[17px] shrink-0" strokeWidth={1.8} aria-hidden />
              {collapsed ? null : (
                <>
                  <span className="flex-1 text-left">Search</span>
                  <span className="opacity-0 transition-opacity group-hover:opacity-100">
                    <Kbd>{modKey('K')}</Kbd>
                  </span>
                </>
              )}
            </button>
          </Wrap>
          {NAV_PRIMARY.map((item) => (
            <PlaceLink
              key={item.to}
              item={item}
              collapsed={collapsed}
              badge={
                item.to === '/shared' && unread > 0 ? (
                  <span className="rounded-full bg-blue px-1.5 text-2xs font-medium text-white tabular-nums">
                    {unread}
                    <span className="sr-only"> new shared</span>
                  </span>
                ) : undefined
              }
            />
          ))}
        </div>

        {collapsed ? null : (
          <>
            <Team />
            <Section
              title="Subjects"
              action={
                <NavLink
                  to="/settings?tab=subjects"
                  aria-label="Add a subject"
                  className="flex size-6 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink"
                >
                  <Plus className="size-3.5" aria-hidden />
                </NavLink>
              }
            >
              {subjects.map((subject) => (
                <SubjectLink key={subject.id} subject={subject} />
              ))}
              {subjects.length === 0 ? (
                <p className="px-2.5 py-1 text-ink-3 select-none">No subjects yet</p>
              ) : null}
            </Section>
            <Recents />
          </>
        )}
      </div>

      <div
        className={cn(
          'w-full shrink-0 p-2.5',
          collapsed ? 'flex flex-col items-center gap-1' : 'flex items-center gap-1',
        )}
      >
        {shared.data?.isAdmin ? <PlaceLink item={NAV_ADMIN} collapsed /> : null}
        {collapsed ? null : (
          <NavLink
            to="/settings"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-1.5 py-1.5 select-none hover:bg-hover"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue text-2xs font-semibold text-white">
              {initials}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium text-ink">{name}</span>
              <span className="block truncate text-2xs text-ink-3">
                {nextExam
                  ? `${Math.max(0, Math.ceil((nextExam.date - now) / DAY))} days to ${nextExam.subject}`
                  : (meta?.yearLevel ?? 'Add exam dates in Settings')}
              </span>
            </span>
          </NavLink>
        )}
        <Wrap label="Settings" collapsed>
          <NavLink
            to="/settings"
            aria-label="Settings"
            className="flex size-9 shrink-0 items-center justify-center rounded-[10px] text-ink-3 hover:bg-hover hover:text-ink"
          >
            <Settings className="size-[17px]" strokeWidth={1.8} aria-hidden />
          </NavLink>
        </Wrap>
      </div>
    </nav>
  )
}
