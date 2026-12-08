import { fingerprintTag } from '@shared/vcaa-format'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  nativeTheme,
  net,
  protocol,
  session,
  shell,
  type IpcMainInvokeEvent,
  systemPreferences,
} from 'electron'
import { APP_NAME, APP_SCHEME } from '@shared/constants'
import { extractText } from './extract-text'
import { AiService } from './ai/service'
import { CalendarSync } from './calendar/sync'
import { lessonEvents } from '@shared/school-alerts'
import { Reminders } from './reminders'
import { CompassConnection } from './compass/connection'
import { SecretStore } from './ai/secrets'
import { broadcast, eventTaps, registerAppHandlers } from './ipc/handlers/app'
import { registerDataHandlers } from './ipc/handlers/data'
import { createIpcRegistry } from './ipc/registry'
import { createFileLogger } from './log'
import { PrefsStore } from './prefs'
import { ProfileManager } from './profiles'
import { buildCsp, isAppUrl, resolveRendererPath } from './security'
import { CommunityLibrary } from './community'
import { MATERIALS } from '@shared/community'
import { GROUP_SUBJECTS } from '@shared/group-subjects'
import { Voice } from './voice'
import { Hearing } from './hearing'
import { PhoneScanner } from './scanner'
import { PhoneCompanion } from './companion'
import { importPaths } from './library'
import { FolderLinks } from './folder-links'
import { registerFolderHandlers } from './ipc/handlers/folders'
import { registerMusicHandlers } from './ipc/handlers/music'
import { setKeepAwake } from './music'
import { registerLogbookHandlers } from './ipc/handlers/logbook'
import { BoardRunner } from './board'
import { localModels } from './ai/local-model'
import {
  allowScreenRecording,
  captureWindow,
  copyImage,
  saveAs,
  saveBytes,
  saveRecording,
  stashBytes,
} from './feedback'
import { Updater } from './updater'
import { createMainWindow, printRouteToPdf } from './window'
import { ScreenBuddy } from './buddy'
import { CaptureWindows } from './capture-windows'
import { MusicGlow } from './music-glow'
import { LessonThumbs } from './lesson-thumbs'
import { OcrQueue } from './ocr'
import { VideoExporter } from './video-export'

// Set by electron-vite while `npm run dev` is running; absent in a built app.
const devServerUrl = (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) || undefined

// End-to-end tests point each run at a throwaway data folder.
const testUserData = process.env['ATLAS_USER_DATA']
// End-to-end tests read files with the packaged text extractor through this hook.
if (testUserData) {
  ;(globalThis as { __atlasExtractText?: typeof extractText }).__atlasExtractText = extractText
}
if (testUserData) app.setPath('userData', testUserData)

app.setName(APP_NAME)

// Must run before the app is ready: gives the packaged renderer a real, secure origin.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
])

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  void main()
}

async function main(): Promise<void> {
  let mainWindow: BrowserWindow | null = null

  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  await app.whenReady()

  const log = createFileLogger(join(app.getPath('userData'), 'logs'), { echo: !app.isPackaged })
  process.on('uncaughtException', (error) => log.error('uncaught exception', error))
  process.on('unhandledRejection', (reason) => log.error('unhandled rejection', reason))

  const prefs = new PrefsStore(join(app.getPath('userData'), 'prefs.json'))
  nativeTheme.themeSource = (await prefs.load()).theme

  registerRendererProtocol()
  lockDownSession()

  const windows = (): BrowserWindow[] => BrowserWindow.getAllWindows()
  const registry = createIpcRegistry<IpcMainInvokeEvent>({
    ipcMain,
    isTrustedSender: (event) =>
      event.senderFrame !== null && isAppUrl(event.senderFrame.url, devServerUrl),
    log,
  })
  registerAppHandlers({ registry, prefs, log, windows })

  const profiles = new ProfileManager(join(app.getPath('userData'), 'profiles'), log)
  const secrets = new SecretStore(join(app.getPath('userData'), 'secrets.json'))
  const ai = new AiService({
    onChanged: (what, id) => {
      if (what === 'library') broadcast(windows(), 'library:changed', { sourceId: id })
    },
    profiles,
    secrets,
    log,
    emitDelta: (payload) => broadcast(windows(), 'ai:delta', payload),
    emitFinished: (payload) => broadcast(windows(), 'ai:finished', payload),
    emitLesson: ({ kind, ...payload }) =>
      kind === 'delta'
        ? broadcast(windows(), 'explainer:delta', payload as { requestId: string; text: string })
        : broadcast(
            windows(),
            'explainer:done',
            payload as {
              requestId: string
              text: string
              provider: string | null
              error: string | null
              tokens?: number | null
            },
          ),
  })
  const calendar = new CalendarSync(profiles, secrets, log, () =>
    broadcast(windows(), 'calendar:changed', { at: Date.now() }),
  )
  const folders = new FolderLinks({
    profile: () => {
      const current = profiles.current
      return current
        ? {
            db: current.db,
            filesDir: profiles.filesDir(current.id),
            dataDir: app.getPath('userData'),
          }
        : null
    },
    log,
    onChanged: (what) =>
      what === 'library'
        ? broadcast(windows(), 'library:changed', { sourceId: null })
        : broadcast(windows(), 'folders:changed', { at: Date.now() }),
  })
  registerFolderHandlers({
    registry,
    folders,
    sourceFile: (sourceId) => {
      const current = profiles.current
      const rel = current?.db.get('sources', sourceId)?.['filePath']
      return current && typeof rel === 'string' ? join(profiles.filesDir(current.id), rel) : null
    },
  })
  registerMusicHandlers({ registry })
  app.on('will-quit', () => setKeepAwake(false))
  registerLogbookHandlers({
    registry,
    profiles,
    printRoute: (hash) => printRouteToPdf({ devServerUrl, hash }),
  })
  app.on('will-quit', () => folders.stop())
  // Picture-only PDFs (GoodNotes booklets, scans): read with on-device OCR, then find questions.
  const ocr = new OcrQueue({
    profile: () => {
      const current = profiles.current
      return current ? { db: current.db, filesDir: profiles.filesDir(current.id) } : null
    },
    log,
    onChanged: (sourceId) => broadcast(windows(), 'library:changed', { sourceId }),
  })
  ocr.start()
  app.on('will-quit', () => ocr.stop())
  registerDataHandlers({
    registry,
    profiles,
    prefs,
    ai,
    calendar,
    log,
    emit: {
      profileChanged: (activeId) => {
        folders.restart()
        broadcast(windows(), 'profile:changed', { activeId })
      },
      libraryChanged: (sourceId) => broadcast(windows(), 'library:changed', { sourceId }),
      dataChanged: (keys) => broadcast(windows(), 'data:changed', { keys }),
    },
    printRoute: (hash) => printRouteToPdf({ devServerUrl, hash }),
    // `shared` is created further down; this only runs later, when an exam is exported.
    publishExamPage: (input) => shared.publishExamPage(input),
  })
  const updater = new Updater({
    log,
    profiles,
    emit: (status) => broadcast(windows(), 'update:changed', status),
    backupRoot: () => join(app.getPath('documents'), 'Atlas Backups'),
  })
  registry.handle('update:status', () => updater.current)
  registry.handle('update:check', () => updater.check())
  registry.handle('update:install', () => updater.install())
  registry.handle('update:moveToApplications', () => updater.moveToApplications())
  registry.handle('update:revealBackup', ({ path }) => {
    if (path.startsWith(join(app.getPath('documents'), 'Atlas Backups')))
      shell.showItemInFolder(path)
  })
  updater.start()
  const compass = new CompassConnection(profiles, log, () => {
    broadcast(windows(), 'compass:changed', { at: Date.now() })
    compass.announce()
  })
  const reminders = new Reminders(profiles, log, (from, to) =>
    lessonEvents(compass.lessons().lessons, from, to),
  )
  reminders.start()
  compass.start()
  registry.handle('compass:status', () => compass.status())
  registry.handle('compass:connect', ({ baseUrl }) =>
    compass.connect(baseUrl, BrowserWindow.getFocusedWindow() ?? undefined),
  )
  registry.handle('compass:sync', () => compass.sync())
  registry.handle('compass:disconnect', () => compass.disconnect())
  registry.handle('compass:tasks', () => compass.tasks())
  registry.handle('compass:lessons', () => compass.lessons())
  ai.setSchoolContext(() => compass.briefing())

  const videos = new VideoExporter({
    devServerUrl,
    log,
    emitProgress: (payload) => broadcast(windows(), 'explainer:exportProgress', payload),
  })
  registry.handle('explainer:exportVideo', async ({ lessonId, title }) => ({
    saved: await videos.export({
      lessonId,
      title,
      parent: BrowserWindow.getFocusedWindow() ?? mainWindow,
    }),
  }))
  registry.handle('explainer:cancelExport', () => videos.cancel())
  registry.handle('explainer:captureFrame', () => videos.frame())
  registry.handle('explainer:videoProgress', ({ done, total }) => videos.progress(done, total))
  registry.handle('explainer:videoReady', ({ bytes }) => videos.finished(bytes))
  registry.handle('explainer:videoFailed', ({ message }) => videos.failed(message))
  const thumbs = new LessonThumbs({ devServerUrl, log, dir: () => filesDirNow() })
  registry.handle('explainer:thumbnail', async ({ lesson }) => ({
    url: await thumbs.thumbnail(lesson),
  }))
  registry.handle('explainer:thumbLesson', () => thumbs.current())
  registry.handle('explainer:thumbDrawn', () => thumbs.drawn())

  const filesDirNow = (): string => {
    const current = profiles.current
    if (!current) throw new Error('no profile open')
    return profiles.filesDir(current.id)
  }
  const shared = new CommunityLibrary({
    secrets,
    log,
    db: () => profiles.db(),
    filesDir: () => {
      const current = profiles.current
      if (!current) throw new Error('no profile open')
      return profiles.filesDir(current.id)
    },
    onLibraryChanged: () => broadcast(windows(), 'library:changed', { sourceId: null }),
    // Uploads are read by the uploader's own AI in the background; the summary and text version
    // then go up with the item so everyone in the group can search and skim it.
    onPublished: ({ id, input, localPath, body }) => {
      void ai
        .digest({
          path: localPath,
          title: input.title,
          description: input.description,
          subject: input.subject,
          material: input.material,
          body: body ?? undefined,
          details: input.autofill
            ? { subjects: GROUP_SUBJECTS.map((g) => g.name), materials: [...MATERIALS] }
            : undefined,
        })
        .then(async (digest) => {
          if (digest && input.aiSummary) {
            await shared.saveDigest({
              id,
              summary: digest.summary,
              text: digest.text,
              by: digest.by,
            })
          }
          if (input.autofill) await shared.applyAiDetails(id, input, digest?.details ?? null)
          broadcast(windows(), 'shared:changed', { id })
        })
        .catch(async (error: unknown) => {
          log.warn(`shared digest failed: ${String(error)}`)
          if (input.autofill) await shared.applyAiDetails(id, input, null).catch(() => undefined)
          broadcast(windows(), 'shared:changed', { id })
        })
    },
  })
  ai.setSharedContext((question) => shared.assistantContext(question))
  registry.handle('shared:status', () => shared.status())
  registry.handle('shared:signIn', (input) => shared.signIn(input))
  registry.handle('shared:setPassword', ({ password }) => shared.setPassword(password))
  registry.handle('shared:signOut', () => shared.signOut())
  registry.handle('shared:usernameFree', ({ username }) => shared.usernameFree(username))
  registry.handle('shared:saveProfile', (input) => shared.saveProfile(input))
  registry.handle('shared:spaces', () => shared.spaces())
  registry.handle('shared:createSpace', (input) => shared.createSpace(input))
  registry.handle('shared:updateSpace', (input) => shared.updateSpace(input))
  registry.handle('shared:deleteSpace', ({ id }) => shared.deleteSpace(id))
  registry.handle('shared:regenerateCode', ({ spaceId }) => shared.regenerateCode(spaceId))
  registry.handle('shared:joinByCode', ({ code }) => shared.joinByCode(code))
  registry.handle('shared:people', ({ spaceId }) => shared.people(spaceId))
  registry.handle('shared:searchUsers', ({ q }) => shared.searchUsers(q))
  registry.handle('shared:invite', (input) => shared.invite(input))
  registry.handle('shared:setRole', (input) => shared.setRole(input))
  registry.handle('shared:removeMember', (input) => shared.removeMember(input))
  registry.handle('shared:leave', ({ spaceId }) => shared.leave(spaceId))
  registry.handle('shared:inbox', () => shared.inbox())
  registry.handle('shared:markRead', () => shared.markRead())
  registry.handle('shared:respondInvite', (input) => shared.respondInvite(input))
  registry.handle('shared:decideRequest', (input) => shared.decideRequest(input))
  registry.handle('shared:list', (query) => shared.list(query))
  registry.handle('shared:get', ({ id }) => shared.get(id))
  registry.handle('shared:pickFile', () => shared.pickFile())
  registry.handle('shared:describeFile', ({ path }) => shared.describeFile(path))
  registry.handle('shared:publish', (input) => shared.publish(input))
  registry.handle('shared:update', (input) => shared.update(input))
  registry.handle('shared:remove', ({ id }) => shared.remove(id))
  registry.handle('shared:react', (input) => shared.react(input))
  registry.handle('shared:remix', ({ id }) => shared.remix(id))
  registry.handle('exam:findShared', ({ fingerprint }) =>
    shared.findByTag(fingerprintTag(fingerprint)),
  )
  registry.handle('exam:share', ({ examId, spaceId }) => shared.shareExam(examId, spaceId ?? null))
  registry.handle('exam:importShared', ({ sharedId, subjectId }) =>
    shared.importExam(sharedId, subjectId),
  )
  registry.handle('vcaa:list', ({ subjectKey }) => shared.official(subjectKey))
  registry.handle('vcaa:import', (input) => shared.importOfficial(input))
  registry.handle('vcaa:open', ({ id }) => shared.openOfficial(id))
  registry.handle('vcaa:overview', () => shared.officialOverview())
  registry.handle('vcaa:autoAdd', () => shared.autoAddOfficial())
  registry.handle('vcaa:topics', ({ subjectKey }) => shared.courseTopics(subjectKey))
  registry.handle('vcaa:questions', ({ subjectKey }) => shared.questionBank(subjectKey))
  registry.handle('vcaa:fillAi', (input) => shared.fillBankAi(input))
  registry.handle('vcaa:addTopics', ({ subjectId }) => shared.addCourseTopics(subjectId))
  registry.handle('shared:capacity', () => shared.capacity())
  registry.handle('shared:recheckAccess', () => shared.recheckAccess())
  const board = new BoardRunner({
    client: () => shared.boardClient(),
    isAdmin: async () => (await shared.status()).isAdmin,
    dataDir: () => app.getPath('userData'),
    log,
    onChange: () => undefined,
  })
  void board.restore()
  app.on('will-quit', () => void board.stop(true))
  registry.handle('board:overview', () => board.overview())
  registry.handle('board:exams', ({ campaignId }) => board.exams(campaignId))
  registry.handle('board:status', () => board.status())
  registry.handle('board:start', ({ jobs }) => board.start(jobs))
  registry.handle('board:resume', () => board.resume())
  registry.handle('board:stop', ({ keep }) => board.stop(keep))
  registry.handle('board:campaignSave', (input) => board.saveCampaign(input))
  registry.handle('board:campaignDelete', ({ id }) => board.deleteCampaign(id))
  registry.handle('admin:access', () => shared.adminAccess())
  registry.handle('admin:setAccess', (input) => shared.adminSetAccess(input))
  registry.handle('admin:setPassword', (input) => shared.adminSetPassword(input))
  registry.handle('admin:deleteAccount', ({ userId }) => shared.adminDeleteAccount(userId))
  registry.handle('admin:setCapacity', ({ capacity }) => shared.adminSetCapacity(capacity))
  registry.handle('admin:setFeatures', (input) => shared.adminSetFeatures(input))
  registry.handle('admin:feedback', () => shared.adminFeedback())
  registry.handle('admin:attachment', ({ id }) => shared.adminAttachment(id))
  registry.handle('admin:setFeedback', (input) => shared.adminSetFeedback(input))
  registry.handle('feedback:capture', () => captureWindow())
  registry.handle('feedback:saveRecording', (input) => saveRecording(input))
  registry.handle('feedback:copyImage', ({ path }) => copyImage(path))
  registry.handle('feedback:saveAs', ({ path }) => saveAs(path))
  registry.handle('feedback:send', (input) => shared.sendFeedback(input))
  allowScreenRecording()

  const voice = new Voice({
    log,
    progress: (p) => broadcast(windows(), 'models:progress', p),
  })
  registry.handle('files:saveBytes', (input) => saveBytes(input))
  registry.handle('files:stashBytes', (input) => stashBytes(input))
  localModels.onProgress((p) =>
    broadcast(windows(), 'models:progress', {
      id: `llm:${p.id}`,
      state: p.failed ? 'error' : p.done ? 'ready' : 'downloading',
      loaded: p.loaded,
      total: p.total,
    }),
  )
  const scanner = new PhoneScanner({
    importFiles: async ({ subjectId, paths }) => {
      const rows = await importPaths(profiles.db(), filesDirNow(), {
        subjectId,
        paths,
        kind: 'class_notes',
      })
      broadcast(windows(), 'library:changed', { sourceId: null })
      return rows.map((r) => ({ id: String(r['id']), title: String(r['title'] ?? '') }))
    },
    onReceived: (item) => broadcast(windows(), 'scanner:received', item),
    onProgress: (pages) => broadcast(windows(), 'scanner:progress', { pages }),
  })
  registry.handle('scanner:start', ({ subjectId }) => scanner.start({ subjectId }))
  registry.handle('scanner:stop', () => scanner.stop())
  app.on('will-quit', () => void scanner.stop())
  const companion = new PhoneCompanion({
    registry,
    rendererRoot: join(__dirname, '../renderer'),
    log,
  })
  registry.handle('companion:status', () => companion.status())
  registry.handle('companion:start', () => companion.start())
  registry.handle('companion:stop', () => companion.stop())
  registry.handle('companion:forget', () => companion.forgetPhones())
  void companion.resume()
  app.on('will-quit', () => void companion.stop(false))
  registry.handle('localai:list', () => localModels.list())
  registry.handle('localai:download', ({ id }) => localModels.download(id))
  registry.handle('localai:cancel', ({ id }) => localModels.cancel(id))
  registry.handle('localai:remove', ({ id }) => localModels.remove(id))
  registry.handle('voice:status', () => voice.state)
  registry.handle('voice:prepare', () => voice.prepare())
  registry.handle('voice:speak', (input) => voice.speak(input))
  const hearing = new Hearing({
    log,
    progress: (p) => broadcast(windows(), 'models:progress', p),
  })
  registry.handle('hearing:status', () => hearing.state)
  registry.handle('hearing:prepare', () => hearing.prepare())
  registry.handle('hearing:transcribe', async ({ pcm }) => ({
    text: await hearing.transcribe(pcm),
  }))
  app.on('will-quit', () => {
    updater.stop()
    voice.stop()
    hearing.stop()
    profiles.lock()
  })
  const missing = registry.missing()
  if (missing.length > 0) log.warn(`ipc channels without a handler: ${missing.join(', ')}`)

  nativeTheme.on('updated', () => {
    broadcast(windows(), 'theme:systemChanged', { dark: nativeTheme.shouldUseDarkColors })
  })

  const openWindow = (): void => {
    mainWindow = createMainWindow({ devServerUrl, log })
    mainWindow.on('closed', () => {
      mainWindow = null
    })
  }
  openWindow()

  // The screen helper: menu bar icon, global shortcuts and the see-through window over the screen.
  const showMain = (hash?: string): void => {
    if (!mainWindow || mainWindow.isDestroyed()) openWindow()
    const window = mainWindow
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
    app.focus({ steal: true })
    if (hash) void window.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`)
  }
  reminders.openMain = showMain
  const buddy = new ScreenBuddy({
    devServerUrl,
    log,
    openMain: showMain,
    extraMenu: () => capture.menuItems(),
  })
  // Quick capture (a global shortcut), stickies and the timer pill: small floating windows that
  // keep working with Atlas's own window closed.
  const capture = new CaptureWindows({
    devServerUrl,
    log,
    profiles,
    openMain: showMain,
    setTrayTitle: (text) => buddy.setTrayTitle(text),
  })
  const musicGlow = new MusicGlow({ devServerUrl })
  registry.handle('music:glow', (config) => musicGlow.set(config))
  app.on('will-quit', () => musicGlow.close())
  registry.handle('capture:show', () => capture.showCapture())
  registry.handle('capture:hide', () => capture.hideCapture())
  registry.handle('float:resize', ({ kind, width, height }) => capture.resize(kind, width, height))
  registry.handle('capture:status', () => capture.status())
  registry.handle('capture:setShortcut', ({ accelerator }) => ({
    registered: capture.setShortcut(accelerator),
  }))
  registry.handle('capture:sticky', ({ tag, open }) =>
    open ? capture.openSticky(tag) : capture.closeSticky(tag),
  )
  registry.handle('pill:set', ({ open }) => capture.setPill(open))
  if (!testUserData) capture.start()
  eventTaps.add((event) => {
    if (event === 'profile:changed' && !testUserData) capture.apply()
  })
  app.on('will-quit', () => capture.stop())
  registry.handle('buddy:hide', () => buddy.hide())
  registry.handle('buddy:interactive', ({ on }) => buddy.setInteractive(on))
  registry.handle('buddy:focus', () => buddy.focus())
  registry.handle('buddy:capture', async () => ({
    shot: await buddy.capture(),
    permission: buddy.permission(),
  }))
  registry.handle('buddy:openPermission', () => buddy.openPermissionSettings())
  registry.handle('buddy:copy', ({ text }) => clipboard.writeText(text))
  registry.handle('buddy:openMain', ({ hash }) => showMain(hash || undefined))
  registry.handle('buddy:shortcuts', () => buddy.shortcuts())
  registry.handle('buddy:try', ({ mode }) => buddy.invoke(mode))
  const applyBuddyPrefs = (): void => {
    const p = prefs.get()
    buddy.setEnabled(p.buddyEnabled && !testUserData)
    buddy.setOpenAtLogin(p.openAtLogin)
  }
  applyBuddyPrefs()
  eventTaps.add((event) => {
    if (event === 'prefs:changed') applyBuddyPrefs()
  })
  app.on('will-quit', () => buddy.stop())

  // First run: fetch the small on-device AI in the background, so dictation follow-ups, titles
  // and quick jobs work without an account. Only once; removing it in Settings keeps it removed.
  if (!testUserData && prefs.get().localAiAuto) {
    setTimeout(() => {
      void (async () => {
        try {
          if ((await localModels.installed()).length === 0) await localModels.download('qwen3-1.7b')
          await prefs.set({ localAiAuto: false })
        } catch (error) {
          log.warn(`on-device AI download failed: ${String(error)}`)
        }
      })()
    }, 20_000)
  }

  // The helper's window counts as a window, so check for the main one itself.
  app.on('activate', () => {
    if (!mainWindow || mainWindow.isDestroyed()) openWindow()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  log.info(`started ${app.getName()} ${app.getVersion()} on ${process.platform}-${process.arch}`)
}

/** Serves the built renderer from `atlas://app/`, with the CSP attached to every response. */
function registerRendererProtocol(): void {
  const rendererRoot = join(__dirname, '../renderer')
  const csp = buildCsp()

  protocol.handle(APP_SCHEME, async (request) => {
    const filePath = resolveRendererPath(rendererRoot, request.url)
    if (!filePath) return new Response('Not found', { status: 404 })

    try {
      const file = await net.fetch(pathToFileURL(filePath).toString())
      const headers = new Headers(file.headers)
      headers.set('Content-Security-Policy', csp)
      headers.set('X-Content-Type-Options', 'nosniff')
      return new Response(file.body, { status: file.status, headers })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

/** No permissions, and (in development) the CSP applied to the dev server's responses. */
function lockDownSession(): void {
  const defaultSession = session.defaultSession
  // Only the microphone (speaking a question) and full screen (watching a lesson), only for
  // Atlas's own pages. Nothing else.
  defaultSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    if (permission === 'fullscreen') return callback(isAppUrl(details.requestingUrl, devServerUrl))
    const types = 'mediaTypes' in details ? (details.mediaTypes ?? []) : []
    const micOnly =
      permission === 'media' &&
      types.length > 0 &&
      types.every((t) => t === 'audio') &&
      isAppUrl(details.requestingUrl, devServerUrl)
    if (!micOnly) return callback(false)
    // Tests use a fake microphone and cannot answer the macOS prompt.
    if (process.platform !== 'darwin' || testUserData) return callback(true)
    if (systemPreferences.getMediaAccessStatus('microphone') === 'granted') return callback(true)
    void systemPreferences
      .askForMediaAccess('microphone')
      .then(callback)
      .catch(() => callback(false))
  })
  defaultSession.setPermissionCheckHandler(
    (_webContents, permission, _origin, details) =>
      permission === 'media' &&
      details.mediaType === 'audio' &&
      isAppUrl(details.requestingUrl ?? '', devServerUrl),
  )

  // YouTube's player refuses a page with no web address of its own (error 153), so its requests
  // carry its own address as the referrer. Only that one host gets this.
  defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://www.youtube-nocookie.com/*'] },
    (details, callback) => {
      callback({
        requestHeaders: { ...details.requestHeaders, Referer: 'https://www.youtube-nocookie.com/' },
      })
    },
  )

  if (!devServerUrl) return
  const csp = buildCsp({ devServerUrl })
  defaultSession.webRequest.onHeadersReceived((details, callback) => {
    if (details.resourceType !== 'mainFrame') {
      callback({})
      return
    }
    callback({
      responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] },
    })
  })
}
