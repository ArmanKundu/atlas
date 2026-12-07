import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { Bug, Focus, Lightbulb, Monitor, Moon, Palette, PanelLeft, Sun } from 'lucide-react'
import type { FeedbackKind } from '@shared/community'
import type { Theme } from '@shared/ipc'
import { CHANGELOG } from '@shared/changelog'
import { useVcaaAutoAdd } from '@/features/exam/useVcaaAutoAdd'
import { useFeatures } from '@/features/access/useFeatures'
import { ChatView } from '@/features/chat/ChatView'
import { FeedbackDialog } from '@/features/feedback/FeedbackDialog'
import { processImportQueue } from '@/features/library/ingest'
import { WhatsNew } from '@/features/whats-new/WhatsNew'
import { changed } from '@/lib/api'
import { useAppState } from '@/lib/app-state'
import { subscribe } from '@/lib/ipc'
import { isModOnly, modKey } from '@/lib/keys'
import { useNarrow } from '@/lib/narrow'
import { useSetting } from '@/lib/settings'
import { CommandPalette } from './CommandPalette'
import { FocusPill } from './FocusPill'
import { useRegisterCommands, type Command } from './commands'
import { NAV_ALL } from './nav'
import { RouteBoundary } from './RouteBoundary'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { UpdateBanner } from './UpdateBanner'

const THEME_COMMANDS: { theme: Theme; title: string; icon: Command['icon'] }[] = [
  { theme: 'system', title: 'Theme: match system', icon: Monitor },
  { theme: 'light', title: 'Theme: light', icon: Sun },
  { theme: 'dark', title: 'Theme: dark', icon: Moon },
]

/** The frame around every screen: sidebar, top bar, the routed view and the command palette. */
export function AppShell() {
  const { prefs, setPrefs, info } = useAppState()
  const navigate = useNavigate()
  const location = useLocation()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const latest = CHANGELOG[0]?.version ?? ''
  const [seen, setSeen, seenLoaded] = useSetting<string>('whatsNew.seen', '')
  const [whatsNew, setWhatsNew] = useState<'card' | 'list' | null>(null)
  const [feedback, setFeedback] = useState<FeedbackKind | null>(null)
  const [feedbackKind, setFeedbackKind] = useState<FeedbackKind>('bug')
  const openFeedback = useCallback((kind: FeedbackKind) => {
    setFeedbackKind(kind)
    setFeedback(kind)
  }, [])
  // Show the latest release's card once, after it lands.
  const [checked, setChecked] = useState(false)
  if (seenLoaded && !checked) {
    setChecked(true)
    // Packaged builds only: a fresh test or dev profile should not open on a pop-up.
    if (latest && seen !== latest && info.isPackaged) setWhatsNew('card')
  }

  // The chat can sit beside any page, so you can ask about what is in front of you.
  const features = useFeatures()
  const [docked, setDocked] = useSetting<boolean>('chat.docked', false)
  const onHome = location.pathname === '/'
  // On a phone the sidebar slides over the page and there is no room to dock the chat.
  const narrow = useNarrow()
  const [drawer, setDrawer] = useState(false)
  const [drawerPath, setDrawerPath] = useState(location.pathname + location.search)
  if (drawerPath !== location.pathname + location.search) {
    setDrawerPath(location.pathname + location.search)
    setDrawer(false)
  }
  const canDock = !narrow && !onHome && (features.loading || features.assistant)
  const toggleChat = useCallback(() => setDocked(!docked), [docked, setDocked])

  const collapsed = prefs.sidebarCollapsed
  const toggleSidebar = useCallback(() => {
    if (narrow) setDrawer((open) => !open)
    else void setPrefs({ sidebarCollapsed: !collapsed }).catch(() => undefined)
  }, [narrow, collapsed, setPrefs])
  const openPalette = useCallback(() => setPaletteOpen(true), [])
  // Focus mode: just the page, no sidebar, top bar or docked chat.
  const [focus, setFocus] = useState(false)

  const commands = useMemo<Command[]>(
    () => [
      ...NAV_ALL.map((item, index) => ({
        id: `go:${item.to}`,
        title: `Go to ${item.label}`,
        group: 'Go to',
        icon: item.icon,
        keywords: item.keywords,
        shortcut: item.to === '/settings' ? modKey(',') : index === 0 ? modKey('1') : undefined,
        run: () => void navigate(item.to),
      })),
      {
        id: 'view:toggle-sidebar',
        title: collapsed ? 'Show sidebar' : 'Hide sidebar',
        group: 'View',
        icon: PanelLeft,
        keywords: ['collapse', 'expand', 'navigation'],
        shortcut: modKey('\\'),
        run: toggleSidebar,
      },
      ...THEME_COMMANDS.map(({ theme, title, icon }) => ({
        id: `theme:${theme}`,
        title,
        group: 'Appearance',
        icon,
        keywords: ['appearance', 'dark mode', 'light mode', 'colour'],
        run: () => void setPrefs({ theme }).catch(() => undefined),
      })),
      {
        id: 'view:focus',
        title: focus ? 'Leave focus mode' : 'Focus mode',
        group: 'View',
        icon: Focus,
        keywords: ['distraction free', 'zen', 'full screen', 'hide sidebar', 'concentrate'],
        shortcut: modKey('⇧F'),
        run: () => setFocus((on) => !on),
      },
      {
        id: 'go:/design',
        title: 'Open the design system',
        group: 'Appearance',
        icon: Palette,
        keywords: ['tokens', 'components', 'mascot', 'styleguide'],
        run: () => void navigate('/design'),
      },
      {
        id: 'help:bug',
        title: 'Report a bug',
        group: 'Help',
        icon: Bug,
        keywords: ['feedback', 'problem', 'screenshot', 'record', 'broken'],
        run: () => openFeedback('bug'),
      },
      {
        id: 'help:idea',
        title: 'Suggest a feature',
        group: 'Help',
        icon: Lightbulb,
        keywords: ['feedback', 'request', 'idea'],
        run: () => openFeedback('idea'),
      },
    ],
    [navigate, collapsed, focus, toggleSidebar, setPrefs, openFeedback],
  )
  useRegisterCommands('shell', commands)
  useVcaaAutoAdd()

  // Make imported PDFs searchable: on launch, and whenever the library changes.
  useEffect(() => {
    void processImportQueue()
    return subscribe('library:changed', () => {
      changed('sources')
      // Background OCR adds the questions it finds in picture-only PDFs (D-090).
      changed('questions')
      void processImportQueue()
    })
  }, [])

  // The school calendar syncs in the background; refresh anything showing events.
  useEffect(() => subscribe('calendar:changed', () => changed('calendarEvents', 'calendar')), [])
  useEffect(() => subscribe('compass:changed', () => changed('compass')), [])
  useEffect(() => subscribe('folders:changed', () => changed('folders')), [])

  // Global shortcuts. One listener for the whole shell.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const mod = event.metaKey || event.ctrlKey
      if (mod && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        setFocus((on) => !on)
        return
      }
      // Esc leaves focus mode, unless it is closing something else (a dialog, a field).
      if (event.key === 'Escape' && event.target === document.body) setFocus(false)
      if (!isModOnly(event)) return
      const key = event.key.toLowerCase()
      if (key === 'k') setPaletteOpen((open) => !open)
      else if (key === '\\') toggleSidebar()
      else if (key === ',') void navigate('/settings')
      else if (key === '1') void navigate('/')
      else if (key === 'j') void navigate(`/?new=${Date.now().toString(36)}`)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate, toggleSidebar])

  return (
    <div className="flex h-full">
      {focus ? <FocusPill onExit={() => setFocus(false)} /> : null}
      {focus ? null : narrow ? (
        drawer ? (
          <div className="fixed inset-0 z-40 flex">
            <div className="h-full shadow-pop">
              <Sidebar collapsed={false} onOpenPalette={openPalette} />
            </div>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setDrawer(false)}
              className="h-full flex-1 bg-black/30"
            />
          </div>
        ) : null
      ) : (
        <Sidebar collapsed={collapsed} onOpenPalette={openPalette} />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {focus ? null : (
          <TopBar
            narrow={narrow}
            sidebarCollapsed={narrow ? !drawer : collapsed}
            onToggleSidebar={toggleSidebar}
            onOpenPalette={openPalette}
            onOpenWhatsNew={() => setWhatsNew('list')}
            onOpenFeedback={openFeedback}
            chatDocked={docked && canDock}
            onToggleChat={canDock ? toggleChat : null}
          />
        )}
        <div className="relative flex min-h-0 flex-1">
          <UpdateBanner />
          <main className="min-h-0 min-w-0 flex-1 overflow-hidden bg-surface">
            <RouteBoundary key={location.pathname} name={location.pathname}>
              <Outlet />
            </RouteBoundary>
          </main>
          {docked && canDock && !focus ? (
            <aside
              aria-label="Chat"
              className="flex w-[380px] shrink-0 flex-col border-l border-line bg-surface"
            >
              <ChatView mode="dock" />
            </aside>
          ) : null}
        </div>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <FeedbackDialog
        open={feedback !== null}
        initialKind={feedbackKind}
        onOpenChange={(open) => !open && setFeedback(null)}
      />
      <WhatsNew
        open={whatsNew !== null}
        startWithList={whatsNew === 'list'}
        onOpenChange={(open) => {
          if (open) return
          setWhatsNew(null)
          if (seen !== latest) setSeen(latest)
        }}
      />
    </div>
  )
}
